/**
 * Dodo Payments adapter.
 *
 * Dodo Payments (dodopayments.com) is a **Merchant-of-Record** — like Polar, it is the legal seller
 * of record, calculates/collects/remits tax across 190+ jurisdictions, and owns chargebacks and
 * disputes. So there is no manual authorize/capture (those throw); refunds, however, are first-class
 * (`refunds.create`). The flow is checkout-session → subscription/payment, synced from **Standard
 * Webhooks** (Svix: `webhook-id` / `webhook-timestamp` / `webhook-signature`), verified by
 * {@link verifyStandardWebhook} — the same scheme as Polar.
 *
 * Takes a loader for a structural `DodoPaymentsClientLike` (so this package never imports the
 * `dodopayments` SDK); pass `async () => new (await import("dodopayments")).default({ bearerToken })`
 * from the app. It runs on the first provider call, keeping the SDK out of the startup graph. Dodo
 * amounts are integer minor units (matching `Money` 1:1), and its billing dates are ISO-8601 strings.
 */
import type DodoPayments from "dodopayments";

import { lazyValue } from "../../../../shared/lazy-value";
import type { PaymentAdapter, WebhookInput } from "../adapter";
import { LunoraPaymentError } from "../errors";
import { idempotencyKey } from "../idempotency";
import { asRecord, checkoutTokenFromMetadata, readBoolean, readEpochMs, readNumber, readString, referenceFromMetadata } from "../json";
import { money, moneyFromMinor, zeroMoney } from "../money";
import requireCustomerEmail from "../require-customer-email";
import type {
    CaptureInput,
    CheckoutInput,
    CheckoutResult,
    Customer,
    CustomerRef,
    PaymentSession,
    PaymentState,
    PortalInput,
    ProviderRefund,
    RefundInput,
    ReportUsageInput,
    Subscription,
    SubscriptionPatch,
    SubscriptionState,
    WebhookAction,
} from "../types";
import { verifyStandardWebhook } from "../webhook";
import makeNotSupported from "./not-supported";
import stateToEventType from "./subscription-event";

/**
 * The `dodopayments` SDK surface the adapter uses, as a structural type — a real `DodoPayments`
 * instance satisfies it without a cast. Resources are `unknown` (the adapter re-types the client as
 * the real `DodoPayments` internally); this keeps the SDK's full type out of the published declarations.
 */
interface DodoPaymentsClientLike {
    readonly checkoutSessions: unknown;
    readonly customers: unknown;
    readonly payments: unknown;
    readonly refunds: unknown;
    readonly subscriptions: unknown;
    readonly usageEvents: unknown;
}

interface DodoPaymentsAdapterOptions {
    readonly client: () => Promise<DodoPaymentsClientLike> | DodoPaymentsClientLike;
    readonly webhookSecret: string;
    readonly webhookToleranceSeconds?: number;
}

const PAYMENT_STATE_BY_DODO_STATUS: Record<string, PaymentState> = {
    cancelled: "canceled",
    failed: "failed",
    partially_captured: "captured",
    partially_captured_and_capturable: "captured",
    processing: "initiated",
    requires_capture: "authorized",
    requires_confirmation: "initiated",
    requires_customer_action: "authorized",
    requires_merchant_action: "authorized",
    requires_payment_method: "initiated",
    succeeded: "captured",
};

const SUBSCRIPTION_STATE_BY_DODO_STATUS: Record<string, SubscriptionState> = {
    active: "active",
    cancelled: "canceled",
    expired: "canceled",
    // SECURITY: `pending` (first payment not completed), `failed`, and `on_hold` (dunning) must not
    // map to an entitling state — see the equivalent `incomplete` note in the Stripe/Polar adapters.
    // Treat them as non-entitling `past_due`; Dodo has no trial status in this enum.
    failed: "past_due",
    on_hold: "past_due",
    past_due: "past_due",
    // A paused subscription is non-entitling until it resumes, but distinct from dunning — it maps to
    // the `paused` state so a `subscription.paused` webhook routes to `subscription.paused` (not the
    // generic `subscription.updated`) and stays consistent with `subscriptionFromDodo`.
    paused: "paused",
    pending: "past_due",
};

const notSupported = makeNotSupported("dodopayments (merchant-of-record)");

/** A whole number of minor units, the only string shape `readMinorUnits` will accept. */
const WHOLE_MINOR_UNITS = /^-?\d+$/;

/**
 * Minor units from a Dodo money field that may arrive as a number **or** a string.
 *
 * `refund.succeeded` carries `Refund.amount` as a `number`, but `dispute.*` carries
 * `GetDispute.amount` as a **string** ("represented as a string to accommodate precision"), which a
 * plain `readNumber` reads as `undefined` — so a lost chargeback reversed `0`.
 *
 * A digits-only string is read as minor units, matching every money field Dodo *does* document
 * (`total_amount`: "the currency's smallest unit — cents for USD, yen for JPY, fils for KWD"). A
 * string that is not a whole number is refused rather than scaled: Dodo does not document the
 * dispute amount's unit, and choosing between `"25.00"` meaning 25 and meaning 2500 is a 100x error
 * on a funds reversal. Returning `undefined` leaves the action with no amount, which `sync.ts`
 * cannot book: it acknowledges the event without touching the session and reports it as
 * `invalid_refund_amount` (the `webhook.applied` observer event carries that reason). The session
 * stays `captured`, and reconcile does not repair it because `paymentFromDodo` sums only
 * `refunds[]`, so that observer reason is the only trace of the lost dispute.
 */
const readMinorUnits = (object: Record<string, unknown>, key: string): bigint | undefined => {
    const value = object[key];

    if (typeof value === "number") {
        // Round before BigInt, as `moneyFromMinor` does: a stray fractional number would throw a
        // RangeError out of the parse path (a webhook 400 → provider retry loop).
        return Number.isFinite(value) ? BigInt(Math.round(value)) : undefined;
    }

    return typeof value === "string" && WHOLE_MINOR_UNITS.test(value) ? BigInt(value) : undefined;
};

const customerIdOf = (object: Record<string, unknown>): string | undefined =>
    readString(asRecord(object.customer), "customer_id") ?? readString(object, "customer_id");

const subscriptionFromDodo = (input: unknown): Subscription => {
    const subscription = asRecord(input);
    const now = Date.now();
    const status = readString(subscription, "status") ?? "";

    return {
        cancelAtPeriodEnd: readBoolean(subscription, "cancel_at_next_billing_date") ?? false,
        createdAt: now,
        currentPeriodEnd: readEpochMs(subscription, "next_billing_date"),
        currentPeriodStart: readEpochMs(subscription, "previous_billing_date"),
        id: readString(subscription, "subscription_id") ?? "",
        priceId: readString(subscription, "product_id") ?? "",
        provider: "dodopayments",
        quantity: readNumber(subscription, "quantity") ?? 1,
        // Never the customer id: `sync.ts` adopts an orphan row only while its referenceId is "".
        referenceId: referenceFromMetadata(subscription) ?? "",
        // Fail closed: an unrecognized Dodo status is treated as non-entitling `past_due`.
        state: SUBSCRIPTION_STATE_BY_DODO_STATUS[status] ?? "past_due",
        updatedAt: now,
    };
};

/**
 * Refunded-to-date on a Dodo `Payment`, summed from the `refunds` list it carries.
 *
 * Only `succeeded` entries count: `RefundStatus` is succeeded | failed | pending | review, and the
 * other three moved no money — a `pending` one may still fail. `amount` is nullable on
 * `RefundListItem`, so an entry without one contributes nothing rather than throwing.
 */
const refundedMinorOf = (payment: Record<string, unknown>): bigint => {
    const { refunds } = payment;

    if (!Array.isArray(refunds)) {
        return 0n;
    }

    let total = 0n;

    for (const entry of refunds) {
        const refund = asRecord(entry);
        const amount = readNumber(refund, "amount");

        if (readString(refund, "status") === "succeeded" && amount !== undefined) {
            total += BigInt(Math.round(amount));
        }
    }

    return total;
};

/**
 * The refunds a Dodo `Payment` carries inline. `refunds.list` cannot filter by payment, so this list is
 * the per-payment read. `review` may still move money, so it counts as pending, and so does a
 * `succeeded` entry with no amount (nullable on `RefundListItem`) or no id: neither could be booked.
 */
const refundsFromDodo = (payment: Record<string, unknown>): ProviderRefund[] => {
    const { refunds } = payment;

    if (!Array.isArray(refunds)) {
        return [];
    }

    const paymentCurrency = readString(payment, "currency") ?? "usd";

    return refunds.map((entry) => {
        const refund = asRecord(entry);
        const refundId = readString(refund, "refund_id") ?? "";
        const amount = readNumber(refund, "amount");
        const status = readString(refund, "status");
        let settled: ProviderRefund["status"] = "pending";

        if (status === "failed") {
            settled = "failed";
        } else if (status === "succeeded" && amount !== undefined && refundId !== "") {
            settled = "succeeded";
        }

        return { amount: moneyFromMinor(amount ?? 0, readString(refund, "currency") ?? paymentCurrency), refundId, status: settled };
    });
};

const paymentFromDodo = (input: unknown): PaymentSession => {
    const payment = asRecord(input);
    const now = Date.now();
    const currency = readString(payment, "currency") ?? "usd";
    const amount = moneyFromMinor(readNumber(payment, "total_amount") ?? 0, currency);
    const captured = PAYMENT_STATE_BY_DODO_STATUS[readString(payment, "status") ?? ""] ?? "initiated";
    const capturedAmount = captured === "captured" ? amount : zeroMoney(currency);

    // Dodo's `Payment` carries its refunds inline, so read them rather than reporting zero. Reporting
    // zero is what reconcile writes: after a missed `refund.succeeded` the ledger says a refunded
    // payment is unrefunded, and the next `refundPayment({ sessionId })` — which Dodo can only take in
    // full — asks it to refund the whole captured amount a second time.
    const refundedMinor = refundedMinorOf(payment);

    // Dodo's `IntentStatus` stays `succeeded` after a refund (that is what its own `refund_status`
    // summary field exists for), so the refunded total is the only thing that can move the state off
    // `captured` here. Without this the row keeps a `captured` state next to a non-zero refunded
    // total, and `reconcile`'s merge — which only guards a refund state against `captured` truth,
    // never the reverse — writes that contradiction through.
    let state = captured;

    if (captured === "captured" && refundedMinor > 0n) {
        state = refundedMinor >= capturedAmount.minorUnits ? "refunded" : "partially_refunded";
    }

    return {
        amount,
        capturedAmount,
        createdAt: now,
        id: readString(payment, "payment_id") ?? "",
        provider: "dodopayments",
        referenceId: referenceFromMetadata(payment) ?? "",
        refundedAmount: money(refundedMinor, currency),
        state,
        updatedAt: now,
    };
};

const mapEvent = (eventId: string, eventType: string, object: Record<string, unknown>): WebhookAction => {
    const base = { eventId, provider: "dodopayments" as const, raw: { object, type: eventType } };
    const currency = readString(object, "currency") ?? "usd";

    switch (eventType) {
        // A lost chargeback (`dispute.lost`) is a definitive funds reversal carrying `amount` +
        // `payment_id` — economically a refund, so it shares the refund mapping (record it so a customer
        // who charges back doesn't stay entitled). Provisional dispute stages move no money and stay
        // `unhandled`; a won dispute needs no transition.
        case "dispute.lost":
        case "refund.succeeded": {
            // `refund.succeeded` reports a number, `dispute.lost` a string — see `readMinorUnits`.
            const minorUnits = readMinorUnits(object, "amount");

            return {
                ...base,
                amount: minorUnits === undefined ? undefined : money(minorUnits, currency),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                // Per-refund identity the sync layer counts the refund once by. A lost dispute has no
                // refund id, so `dispute_id` stands in: distinct from every refund id, its reversal is
                // never mistaken for a refund already booked.
                refundId: readString(object, "refund_id") ?? readString(object, "dispute_id"),
                ...(eventType === "dispute.lost" ? { reversal: "dispute" as const } : {}),
                sessionId: readString(object, "payment_id"),
                type: "payment.refunded",
            };
        }
        // A cancelled payment never settled — record it as a non-entitling failure (there is no
        // dedicated `payment.canceled` action; `failed` is the closest non-entitling state).
        case "payment.cancelled":
        case "payment.failed": {
            return {
                ...base,
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "payment_id"),
                type: "payment.failed",
            };
        }
        case "payment.succeeded": {
            return {
                ...base,
                amount: moneyFromMinor(readNumber(object, "total_amount") ?? 0, currency),
                customerId: customerIdOf(object),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "payment_id"),
                subscriptionId: readString(object, "subscription_id"),
                type: "payment.captured",
            };
        }
        // Moves no money; it only lets a facade refund still pending on this payment be retried.
        case "refund.failed": {
            return { ...base, refundId: readString(object, "refund_id"), sessionId: readString(object, "payment_id"), type: "payment.refund_failed" };
        }

        case "subscription.active":
        case "subscription.cancelled":
        case "subscription.expired":
        case "subscription.failed":
        case "subscription.on_hold":
        case "subscription.past_due":
        case "subscription.paused":
        case "subscription.plan_changed":
        case "subscription.renewed":
        case "subscription.unpaused":
        case "subscription.updated": {
            // The event name is authoritative for a pause: older Dodo `SubscriptionStatus` generations
            // (pending|active|on_hold|cancelled|failed|expired) have no `paused` member, so a
            // `subscription.paused` payload cannot always say so itself. Read from the status alone, a
            // deliberate pause landed on the fail-closed `past_due` and raised the dunning alert
            // `sync.ts` emits for it. `paused` is non-entitling either way — this only stops a
            // customer-initiated pause from being reported as a failed payment.
            //
            // The label lasts until the next `reconcile` and no longer: `getSubscriptionStatus` reads
            // the same enum, so it re-reports `past_due` and reconcile — which trusts the adapter for
            // subscriptions — writes that back (as `reconcile.drift`, not a fresh dunning alert). Not
            // preserved the way `mergePaymentTruth` preserves a refund: a refund is monotone and
            // fails safe, whereas pinning `paused` over provider truth would keep a subscription that
            // resumed out-of-band non-entitling forever, defeating the one sweep meant to catch a
            // missed resume. So `paused -> resume` is a webhook-only edge here; on Stripe and Creem,
            // whose status enums do carry `paused`, the label survives reconcile.
            const status = eventType === "subscription.paused" ? "paused" : readString(object, "status");

            return {
                ...base,
                cancelAtPeriodEnd: readBoolean(object, "cancel_at_next_billing_date"),
                currentPeriodEnd: readEpochMs(object, "next_billing_date"),
                currentPeriodStart: readEpochMs(object, "previous_billing_date"),
                customerId: customerIdOf(object),
                priceId: readString(object, "product_id"),
                quantity: readNumber(object, "quantity"),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                subscriptionId: readString(object, "subscription_id"),
                // Fail closed before `stateToEventType` — an unmapped status must not degrade to a
                // state-preserving metadata patch.
                type: stateToEventType(SUBSCRIPTION_STATE_BY_DODO_STATUS[status ?? ""] ?? "past_due"),
            };
        }

        default: {
            // payment.processing, other dispute.*, license_key.* — no state transition here.
            return { ...base, type: "unhandled" };
        }
    }
};

export const createDodoPaymentsAdapter = (options: DodoPaymentsAdapterOptions): PaymentAdapter => {
    const { webhookSecret } = options;
    // Use the loaded client as the real `DodoPayments` internally so every call is checked against the SDK.
    const loadClient = lazyValue(async () => (await options.client()) as unknown as DodoPayments);

    return {
        // Dodo is a Merchant-of-Record: it moves the money, so there is no manual payment-intent
        // authorize/capture/cancel. Refunds, however, are supported below.
        cancelPayment: () => notSupported("manual payment cancellation"),

        cancelSubscription: async (subscriptionId, cancelOptions) => {
            const client = await loadClient();

            // Same endpoint either way — only the body differs (schedule vs. immediate). `as const` keeps
            // "cancelled" a literal so it satisfies Dodo's `SubscriptionStatus` enum, not a widened string.
            const body = cancelOptions?.atPeriodEnd ? { cancel_at_next_billing_date: true } : { status: "cancelled" as const };

            return subscriptionFromDodo(await client.subscriptions.update(subscriptionId, body));
        },

        capabilities: { affiliateCode: false, checkoutExpiry: false, merchantOfRecord: true, portal: true, referenceSource: "metadata", usageMetering: true },

        capturePayment: (_input: CaptureInput) => notSupported("manual capture"),

        createCheckout: async (input: CheckoutInput): Promise<CheckoutResult> => {
            const client = await loadClient();

            const session = asRecord(
                await client.checkoutSessions.create({
                    // An existing Dodo customer is attached by id; otherwise Dodo collects one at checkout.
                    customer: input.customerId ? { customer_id: input.customerId } : undefined,
                    // Pin the framework-controlled `checkoutToken` and `referenceId` LAST so caller metadata can never override them.
                    metadata: { ...input.metadata, checkoutToken: input.checkoutToken, referenceId: input.referenceId },
                    product_cart: [{ product_id: input.priceId, quantity: input.quantity ?? 1 }],
                    return_url: input.successUrl,
                }),
            );

            return { id: readString(session, "session_id") ?? "", provider: "dodopayments", url: readString(session, "checkout_url") ?? "" };
        },

        createPortalSession: async (input: PortalInput) => {
            const client = await loadClient();

            const session = asRecord(await client.customers.customerPortal.create(input.customerId, { return_url: input.returnUrl }));

            return { url: readString(session, "link") ?? readString(session, "url") ?? "" };
        },

        getOrCreateCustomer: async (ref: CustomerRef): Promise<Customer> => {
            const client = await loadClient();

            // Dodo's `customers.create` is NOT idempotent by email, so a retried/raced first checkout
            // for the same reference would mint duplicate customers. The store lookup the facade puts in
            // front of this call is what actually prevents that: the key below is not relied on (see the
            // `@lunora/payment` idempotency docblock). It is passed so SDK releases that send it can.
            const customer = asRecord(
                await client.customers.create(
                    { email: requireCustomerEmail("dodopayments", ref), name: ref.metadata?.name ?? ref.referenceId },
                    { idempotencyKey: idempotencyKey("customer", "dodopayments", ref.referenceId) },
                ),
            );

            return {
                createdAt: Date.now(),
                email: readString(customer, "email") ?? ref.email,
                id: readString(customer, "customer_id") ?? "",
                provider: "dodopayments",
                referenceId: ref.referenceId,
            };
        },

        getPaymentStatus: async (sessionId) => {
            const client = await loadClient();

            return paymentFromDodo(await client.payments.retrieve(sessionId));
        },

        getSubscriptionStatus: async (subscriptionId) => {
            const client = await loadClient();

            return subscriptionFromDodo(await client.subscriptions.retrieve(subscriptionId));
        },

        identifier: "dodopayments",

        listRefunds: async (sessionId) => {
            const client = await loadClient();

            return refundsFromDodo(asRecord(await client.payments.retrieve(sessionId)));
        },

        parseWebhook: async ({ headers, payload }: WebhookInput): Promise<WebhookAction> => {
            const webhookId = headers.get("webhook-id") ?? "";

            await verifyStandardWebhook({
                payload,
                secret: webhookSecret,
                toleranceSeconds: options.webhookToleranceSeconds,
                webhookId,
                webhookSignature: headers.get("webhook-signature") ?? "",
                webhookTimestamp: headers.get("webhook-timestamp") ?? "",
            });

            const event = asRecord(JSON.parse(payload));

            // Standard Webhooks carries no body id, so the `webhook-id` header is our idempotency key.
            // `timestamp` is the body's ISO-8601 "when the event occurred" — the ordering key for sync.
            return { ...mapEvent(webhookId, readString(event, "type") ?? "", asRecord(event.data)), occurredAt: readEpochMs(event, "timestamp") };
        },

        refundPayment: async (input: RefundInput) => {
            // Dodo's refund API takes no flat amount — a partial refund is expressed per line item
            // (`items[].item_id` + amount), which this amount-based interface can't supply. Fail loudly
            // rather than silently issuing a FULL refund when a partial one was requested.
            if (input.amount !== undefined) {
                throw new LunoraPaymentError(
                    "PROVIDER_ERROR",
                    "dodopayments refunds a payment in full; partial refunds require line items and aren't supported here",
                );
            }

            const client = await loadClient();
            const refund = asRecord(await client.refunds.create({ payment_id: input.sessionId, reason: input.reason }));
            const currency = readString(refund, "currency") ?? "usd";
            const refundedAmount = moneyFromMinor(readNumber(refund, "amount") ?? 0, currency);

            // Dodo refunds can settle asynchronously (`pending`/`review` → later `refund.succeeded` or
            // `refund.failed`). Reflect the refund's real status instead of optimistically claiming
            // "refunded"; the webhook-synced store stays authoritative for the final state. `pending`
            // says so explicitly, so the facade does not have to infer it from the SESSION's state —
            // it holds its ledger back until `refund.succeeded` lands, because `refund.failed` reverses
            // no money and would leave an optimistic write over-stating the row for good.
            const refundId = readString(refund, "refund_id") ?? "";
            // A settled refund is booked by its id; one whose id could not be read is held as pending, so its
            // webhook (which carries the id) or `settlePendingRefund` books it, as `listRefunds` treats it.
            const settled = readString(refund, "status") === "succeeded" && refundId !== "";
            const state: PaymentState = settled ? "refunded" : "captured";

            return {
                amount: refundedAmount,
                capturedAmount: refundedAmount,
                createdAt: Date.now(),
                id: input.sessionId,
                pending: !settled,
                provider: "dodopayments",
                referenceId: "",
                refundedAmount,
                // The same id Dodo's confirming `refund.succeeded` carries.
                refundId,
                state,
                updatedAt: Date.now(),
            };
        },

        reportUsage: async (input: ReportUsageInput) => {
            const client = await loadClient();

            // Dodo usage-events ingest: one event per usage record, keyed to the Dodo customer id; the
            // idempotency key dedupes, and metadata carries the metered value.
            await client.usageEvents.ingest({
                events: [
                    {
                        customer_id: input.customerId ?? input.referenceId,
                        event_id: input.idempotencyKey,
                        event_name: input.featureId,
                        metadata: { value: input.quantity },
                        timestamp: input.timestamp === undefined ? undefined : new Date(input.timestamp).toISOString(),
                    },
                ],
            });
        },

        resumeSubscription: async (subscriptionId) => {
            const client = await loadClient();

            const subscription = await client.subscriptions.update(subscriptionId, { cancel_at_next_billing_date: false });

            return subscriptionFromDodo(subscription);
        },

        updateSubscription: async (subscriptionId, patch: SubscriptionPatch) => {
            const client = await loadClient();

            // A plan and/or quantity change goes through Dodo's dedicated change-plan endpoint (prorated
            // immediately), then we re-read the authoritative subscription. `changePlan` REQUIRES BOTH
            // `product_id` and `quantity`, so a patch that sets only one side (plan-only OR quantity-only)
            // must fill the other from the current subscription — otherwise the missing side would
            // silently reset (a quantity-only patch was previously dropped entirely).
            if (patch.priceId !== undefined || patch.quantity !== undefined) {
                const current = asRecord(
                    patch.priceId !== undefined && patch.quantity !== undefined ? undefined : await client.subscriptions.retrieve(subscriptionId),
                );

                // Un-deduped on purpose, for want of anywhere to put a key: `SubscriptionChangePlanParams`
                // has no idempotency field and the header one is not relied on. A retry may prorate twice.
                await client.subscriptions.changePlan(subscriptionId, {
                    product_id: patch.priceId ?? readString(current, "product_id") ?? "",
                    proration_billing_mode: "prorated_immediately",
                    quantity: patch.quantity ?? readNumber(current, "quantity") ?? 1,
                });
            }

            return subscriptionFromDodo(await client.subscriptions.retrieve(subscriptionId));
        },
    };
};

export type { DodoPaymentsAdapterOptions, DodoPaymentsClientLike };
