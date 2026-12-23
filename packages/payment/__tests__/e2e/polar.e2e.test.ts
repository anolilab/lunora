/**
 * Polar, end to end: the real `@polar-sh/sdk` against a local fake of Polar's API, through the facade.
 * The provider is never reached; what is fake is only the provider's side of the socket. The fixtures
 * are typed with the SDK's own models for the API version the adapter pins, so they follow Polar's
 * wire shape (snake_case, ISO-8601 strings) rather than what the adapter happens to read.
 */
import { createHmac } from "node:crypto";

import type { models } from "@polar-sh/sdk/2026-10";
import { createPolar } from "@polar-sh/sdk/2026-10";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createPayment } from "../../src/create-payment";
import { money } from "../../src/money";
import { createPolarAdapter } from "../../src/providers/polar";
import { MemoryPaymentStore } from "../../src/store";
import type { FakeProvider } from "./provider-server";
import { startFakeProvider, webhookRequest } from "./provider-server";

const WEBHOOK_SECRET = "whsec_test";
const REFERENCE = "user_1";
const AT = "2026-11-01T00:00:00.000Z";

let provider: FakeProvider;

const customerEntity: models.CustomerIndividual = {
    avatar_url: null,
    billing_address: null,
    billing_name: null,
    created_at: AT,
    deleted_at: null,
    email: "buyer@example.com",
    email_verified: false,
    external_id: REFERENCE,
    first_user_event_at: null,
    id: "cus_1",
    metadata: { referenceId: REFERENCE },
    modified_at: null,
    name: null,
    organization_id: "org_1",
    tax_id: null,
    type: "individual",
};

const productEntity: models.Product = {
    attached_custom_fields: [],
    benefits: [],
    created_at: AT,
    description: null,
    id: "prod_pro",
    is_archived: false,
    is_deletable: false,
    is_recurring: true,
    medias: [],
    metadata: {},
    meter_interval: null,
    meter_interval_count: null,
    modified_at: null,
    name: "Pro",
    organization_id: "org_1",
    prices: [],
    recurring_interval: "month",
    recurring_interval_count: 1,
    trial_interval: null,
    trial_interval_count: null,
    visibility: "public",
};

/** A subscription as Polar serves it, and as its webhooks carry it in `data`. */
const subscriptionEntity = (status: models.SubscriptionStatus, cancelAtPeriodEnd = false, checkoutToken?: string): models.Subscription => {
    return {
        amount: 1000,
        cancel_at_period_end: cancelAtPeriodEnd,
        canceled_at: status === "canceled" ? AT : null,
        checkout_id: null,
        created_at: AT,
        currency: "usd",
        current_meter_period_end: null,
        current_meter_period_start: null,
        current_period_end: "2026-12-01T00:00:00.000Z",
        current_period_start: AT,
        customer: customerEntity,
        customer_cancellation_comment: null,
        customer_cancellation_reason: null,
        customer_id: "cus_1",
        discount: null,
        discount_id: null,
        ended_at: status === "canceled" ? AT : null,
        ends_at: null,
        id: "sub_1",
        metadata: checkoutToken === undefined ? { referenceId: REFERENCE } : { checkoutToken, referenceId: REFERENCE },
        meters: [],
        modified_at: null,
        pause_at_period_end: false,
        paused_at: null,
        pending_update: null,
        prices: [],
        product: productEntity,
        product_id: "prod_pro",
        recurring_interval: "month",
        recurring_interval_count: 1,
        resumes_at: null,
        seats: null,
        started_at: AT,
        status,
        trial_end: null,
        trial_start: null,
        units: null,
    };
};

const checkoutEntity: models.Checkout = {
    active_trial_interval: null,
    active_trial_interval_count: null,
    allow_discount_codes: true,
    allow_trial: null,
    amount: 1000,
    attached_custom_fields: null,
    billing_address_fields: { city: "optional", country: "optional", line1: "optional", line2: "optional", postal_code: "optional", state: "optional" },
    client_secret: "polar_c_secret",
    created_at: AT,
    currency: "usd",
    customer_billing_address: null,
    customer_billing_name: null,
    customer_email: null,
    customer_id: "cus_1",
    customer_ip_address: null,
    customer_metadata: {},
    customer_name: null,
    customer_tax_id: null,
    discount: null,
    discount_amount: 0,
    discount_id: null,
    embed_origin: null,
    expires_at: "2026-11-02T00:00:00.000Z",
    external_customer_id: REFERENCE,
    id: "ch_1",
    is_business_customer: false,
    is_discount_applicable: false,
    is_free_product_price: false,
    is_payment_form_required: true,
    is_payment_required: true,
    is_payment_setup_required: false,
    max_units: null,
    metadata: { referenceId: REFERENCE },
    min_units: null,
    modified_at: null,
    net_amount: 1000,
    organization_id: "org_1",
    payment_method_type: null,
    payment_processor: "stripe",
    payment_processor_metadata: {},
    prices: null,
    product: null,
    product_id: null,
    product_price: null,
    product_price_id: null,
    products: [],
    require_billing_address: false,
    return_url: null,
    status: "open",
    subscription_id: null,
    success_url: "https://app.example.com/billing",
    tax_amount: null,
    tax_behavior: null,
    total_amount: 1000,
    trial_end: null,
    trial_interval: null,
    trial_interval_count: null,
    units: null,
    url: "https://polar.test/checkout/ch_1",
};

/** A paid order of 100.00 net plus 20.00 tax, 30.00 net (36.00 gross) of it already refunded. */
const orderEntity: models.Order = {
    applied_balance_amount: 0,
    billing_address: null,
    billing_name: null,
    billing_reason: "purchase",
    checkout_id: null,
    created_at: AT,
    currency: "usd",
    custom_field_data: {},
    customer: customerEntity,
    customer_id: "cus_1",
    description: "Pro",
    discount: null,
    discount_amount: 0,
    discount_id: null,
    due_amount: 0,
    id: "ord_1",
    invoice_number: null,
    is_invoice_generated: false,
    items: [],
    metadata: { referenceId: REFERENCE },
    modified_at: null,
    net_amount: 10_000,
    paid: true,
    platform_fee_amount: 0,
    platform_fee_currency: null,
    product: null,
    product_id: "prod_pro",
    receipt_number: null,
    refundable_amount: 7000,
    refundable_tax_amount: 1400,
    refunded_amount: 3000,
    refunded_tax_amount: 600,
    status: "partially_refunded",
    subscription: null,
    subscription_id: null,
    subtotal_amount: 10_000,
    tax_amount: 2000,
    total_amount: 12_000,
    units: null,
};

const refundEntity = (id: string, amount: number, status: models.Refund["status"]): models.Refund => {
    return {
        amount,
        created_at: AT,
        currency: "usd",
        customer_id: "cus_1",
        dispute: null,
        id,
        metadata: {},
        modified_at: null,
        order_id: "ord_1",
        organization_id: "org_1",
        reason: "customer_request",
        revoke_benefits: false,
        status,
        subscription_id: null,
        tax_amount: amount / 5,
    };
};

const polarClient = () => createPolar({ accessToken: "polar_oat_test", baseUrl: provider.url });

const facade = (store: MemoryPaymentStore) => {
    const client = polarClient();

    return createPayment({
        adapter: createPolarAdapter({ client: () => client, webhookSecret: WEBHOOK_SECRET }),
        authorize: (referenceId) => referenceId === REFERENCE,
        store,
    });
};

const adapterOverHttp = () => {
    const client = polarClient();

    return createPolarAdapter({ client: () => client, webhookSecret: WEBHOOK_SECRET });
};

const jsonBody = (index: number): unknown => JSON.parse(provider.requests[index]?.body ?? "{}");

/**
 * A subscription event, signed the way Polar signs its webhooks: Standard Webhooks, with the HMAC
 * keyed by the secret's UTF-8 bytes (`keyEncoding: "utf8"` in the adapter).
 */
const signedSubscriptionEvent = (type: string, status: models.SubscriptionStatus, webhookId: string, checkoutToken?: string) => {
    const body = JSON.stringify({ api_version: "2026-10", data: subscriptionEntity(status, false, checkoutToken), timestamp: AT, type });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", Buffer.from(WEBHOOK_SECRET, "utf8")).update(`${webhookId}.${timestamp}.${body}`).digest("base64");

    return { body, headers: { "webhook-id": webhookId, "webhook-signature": `v1,${signature}`, "webhook-timestamp": timestamp } };
};

const deliver = (event: { body: string; headers: Record<string, string> }) => webhookRequest(event.body, event.headers);

/** Start the checkout the subscription comes from, as the app does, and answer the token Polar received with it. */
const startCheckout = async (payment: ReturnType<typeof facade>): Promise<string> => {
    await payment.createCheckout({
        email: "buyer@example.com",
        mode: "subscription",
        priceId: "prod_pro",
        referenceId: REFERENCE,
        successUrl: "https://app.example.com/billing",
    });

    const sent = provider.requests.find((request) => request.method === "POST" && request.path === "/v1/checkouts/");
    const { metadata } = JSON.parse(sent?.body ?? "{}") as { metadata?: { checkoutToken?: string } };

    provider.clear();

    return metadata?.checkoutToken ?? "";
};

describe("polar e2e", () => {
    beforeAll(async () => {
        provider = await startFakeProvider();
    });

    beforeEach(() => {
        provider.clear();
        // Polar answers its create endpoints with 201.
        provider.route("POST", "/v1/customers/", () => {
            return { body: customerEntity, status: 201 };
        });
        provider.route("POST", "/v1/checkouts/", () => {
            return { body: checkoutEntity, status: 201 };
        });
        provider.route("GET", "/v1/subscriptions/sub_1", () => {
            return { body: subscriptionEntity("canceled") };
        });
        // An immediate cancel is a revoke: DELETE /v1/subscriptions/{id}.
        provider.route("DELETE", "/v1/subscriptions/sub_1", () => {
            return { body: subscriptionEntity("canceled") };
        });
    });

    afterAll(async () => {
        await provider.close();
    });

    it("creates a checkout over HTTP, bound to the minted customer, and returns the hosted URL", async () => {
        expect.assertions(6);

        const store = new MemoryPaymentStore();
        const payment = facade(store);

        const result = await payment.createCheckout({
            email: "buyer@example.com",
            mode: "subscription",
            priceId: "prod_pro",
            referenceId: REFERENCE,
            successUrl: "https://app.example.com/billing",
        });

        expect(result.url).toBe("https://polar.test/checkout/ch_1");
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual(["POST /v1/customers/", "POST /v1/checkouts/"]);
        // The adapter is pinned to one Polar API version; every request must carry it.
        expect(provider.requests.map((request) => request.headers["polar-version"])).toStrictEqual(["2026-10", "2026-10"]);
        expect(jsonBody(0)).toMatchObject({ email: "buyer@example.com", external_id: REFERENCE, type: "individual" });
        expect(jsonBody(1)).toMatchObject({
            customer_id: "cus_1",
            external_customer_id: REFERENCE,
            metadata: { referenceId: REFERENCE },
            products: ["prod_pro"],
            success_url: "https://app.example.com/billing",
        });
        await expect(store.getCustomerByReference("polar", REFERENCE)).resolves.toMatchObject({ id: "cus_1" });
    });

    it("adopts the customer holding our external id when Polar answers the create with a 422", async () => {
        expect.assertions(2);

        provider.route("POST", "/v1/customers/", () => {
            return {
                body: { detail: [{ loc: ["body", "external_id"], msg: "A customer with this external ID already exists.", type: "value_error" }] },
                status: 422,
            };
        });
        provider.route("GET", `/v1/customers/external/${REFERENCE}`, () => {
            return { body: customerEntity };
        });

        const customer = await adapterOverHttp().getOrCreateCustomer({ email: "buyer@example.com", referenceId: REFERENCE });

        expect(customer).toMatchObject({ email: "buyer@example.com", id: "cus_1", referenceId: REFERENCE });
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual([
            "POST /v1/customers/",
            `GET /v1/customers/external/${REFERENCE}`,
        ]);
    });

    it("applies a signed subscription.active webhook and stores the subscription for its reference", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const payment = facade(store);

        const response = await payment.handleWebhook(deliver(signedSubscriptionEvent("subscription.active", "active", "msg_1", await startCheckout(payment))));

        expect(response.status).toBe(200);
        await expect(store.getSubscription("polar", "sub_1")).resolves.toMatchObject({ priceId: "prod_pro", referenceId: REFERENCE, state: "active" });
        // A webhook is applied from its body alone: nothing is fetched from the provider.
        expect(provider.requests).toStrictEqual([]);
    });

    it("refuses a webhook whose signature does not match, and stores nothing", async () => {
        expect.assertions(2);

        const store = new MemoryPaymentStore();
        const payment = facade(store);
        const event = signedSubscriptionEvent("subscription.active", "active", "msg_2");

        const response = await payment.handleWebhook(
            deliver({ ...event, headers: { ...event.headers, "webhook-signature": `v1,${Buffer.alloc(32).toString("base64")}` } }),
        );

        expect(response.status).toBe(400);
        await expect(store.getSubscription("polar", "sub_1")).resolves.toBeUndefined();
    });

    it("reads the provider's live status over HTTP, not the stored row", async () => {
        expect.assertions(4);

        const store = new MemoryPaymentStore();
        const payment = facade(store);

        await payment.handleWebhook(deliver(signedSubscriptionEvent("subscription.active", "active", "msg_3", await startCheckout(payment))));
        provider.clear();

        const live = await payment.getSubscriptionStatus("sub_1");

        expect(live.state).toBe("canceled");
        expect(live.currentPeriodEnd).toBe(Date.parse("2026-12-01T00:00:00.000Z"));
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual(["GET /v1/subscriptions/sub_1"]);
        await expect(store.getSubscription("polar", "sub_1")).resolves.toMatchObject({ state: "active" });
    });

    it("cancels immediately over HTTP with a revoke and records the provider's answer", async () => {
        expect.assertions(3);

        const store = new MemoryPaymentStore();
        const payment = facade(store);

        await payment.handleWebhook(deliver(signedSubscriptionEvent("subscription.active", "active", "msg_4", await startCheckout(payment))));
        provider.clear();

        const cancelled = await payment.cancelSubscription("sub_1");

        expect(cancelled.state).toBe("canceled");
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual(["DELETE /v1/subscriptions/sub_1"]);
        await expect(store.getSubscription("polar", "sub_1")).resolves.toMatchObject({ state: "canceled" });
    });

    it("cancels at period end over HTTP with a PATCH carrying cancel_at_period_end", async () => {
        expect.assertions(3);

        provider.route("PATCH", "/v1/subscriptions/sub_1", () => {
            return { body: subscriptionEntity("active", true) };
        });

        const subscription = await adapterOverHttp().cancelSubscription("sub_1", { atPeriodEnd: true });

        expect(subscription).toMatchObject({ cancelAtPeriodEnd: true, state: "active" });
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual(["PATCH /v1/subscriptions/sub_1"]);
        expect(jsonBody(0)).toStrictEqual({ cancel_at_period_end: true });
    });

    it("reads an order's captured and refunded totals over HTTP, tax-inclusive", async () => {
        expect.assertions(3);

        provider.route("GET", "/v1/orders/ord_1", () => {
            return { body: orderEntity };
        });

        const session = await adapterOverHttp().getPaymentStatus("ord_1");

        expect(session).toMatchObject({ amount: money(12_000, "USD"), referenceId: REFERENCE, state: "partially_refunded" });
        expect(session.refundedAmount).toStrictEqual(money(3600, "USD"));
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual(["GET /v1/orders/ord_1"]);
    });

    it("refunds over HTTP: reads the order, then posts a net amount with a closed-enum reason", async () => {
        expect.assertions(3);

        provider.route("GET", "/v1/orders/ord_1", () => {
            return { body: orderEntity };
        });
        provider.route("POST", "/v1/refunds/", (request) => {
            const { amount } = JSON.parse(request.body) as { amount: number };

            return { body: refundEntity("ref_1", amount, "succeeded"), status: 201 };
        });

        const refunded = await adapterOverHttp().refundPayment({ amount: money(1200, "USD"), reason: "changed my mind", sessionId: "ord_1" });

        expect(refunded).toMatchObject({ pending: false, refundId: "ref_1", refundedAmount: money(1200, "USD"), state: "refunded" });
        expect(provider.requests.map((request) => `${request.method} ${request.path}`)).toStrictEqual(["GET /v1/orders/ord_1", "POST /v1/refunds/"]);
        expect(jsonBody(1)).toStrictEqual({ amount: 1000, order_id: "ord_1", reason: "other" });
    });

    it("lists an order's refunds over HTTP across every page", async () => {
        expect.assertions(2);

        provider.route("GET", "/v1/refunds/", (request) => {
            const page = Number(new URLSearchParams(request.search).get("page"));
            const items = page === 1 ? [refundEntity("ref_a", 1000, "succeeded")] : [refundEntity("ref_b", 500, "pending")];

            return { body: { items, pagination: { max_page: 2, total_count: 2 } } };
        });

        await expect(adapterOverHttp().listRefunds?.("ord_1")).resolves.toStrictEqual([
            { amount: money(1200, "USD"), refundId: "ref_a", status: "succeeded" },
            { amount: money(600, "USD"), refundId: "ref_b", status: "pending" },
        ]);
        expect(
            provider.requests.map((request) => {
                const query = new URLSearchParams(request.search);

                return `${request.method} ${request.path} order_id=${String(query.get("order_id"))} limit=${String(query.get("limit"))} page=${String(query.get("page"))}`;
            }),
        ).toStrictEqual(["GET /v1/refunds/ order_id=ord_1 limit=100 page=1", "GET /v1/refunds/ order_id=ord_1 limit=100 page=2"]);
    });

    it("opens a customer portal session over HTTP", async () => {
        expect.assertions(2);

        provider.route("POST", "/v1/customer-sessions/", () => {
            return {
                body: {
                    created_at: AT,
                    customer: customerEntity,
                    customer_id: "cus_1",
                    customer_portal_url: "https://polar.test/portal/cus_1",
                    expires_at: AT,
                    id: "cs_1",
                    modified_at: null,
                    return_url: null,
                    token: "polar_cst_test",
                } satisfies models.CustomerSession,
                status: 201,
            };
        });

        await expect(
            adapterOverHttp().createPortalSession({ customerId: "cus_1", referenceId: REFERENCE, returnUrl: "https://app.example.com" }),
        ).resolves.toStrictEqual({
            url: "https://polar.test/portal/cus_1",
        });
        expect(jsonBody(0)).toStrictEqual({ customer_id: "cus_1" });
    });

    it("ingests usage over HTTP keyed on the external customer id, deduped on the idempotency key", async () => {
        expect.assertions(1);

        provider.route("POST", "/v1/events/ingest", () => {
            return { body: { duplicates: 0, inserted: 1 } satisfies models.EventsIngestResponse };
        });

        await adapterOverHttp().reportUsage?.({
            featureId: "api_calls",
            idempotencyKey: "usage_1",
            quantity: 3,
            referenceId: REFERENCE,
            timestamp: Date.parse(AT),
        });

        expect(jsonBody(0)).toStrictEqual({
            events: [{ external_customer_id: REFERENCE, external_id: "usage_1", metadata: { value: 3 }, name: "api_calls", timestamp: AT }],
        });
    });
});
