/**
 * Creem adapter.
 *
 * Creem (creem.io) is a **Merchant-of-Record** for software — like Polar and Dodo Payments, it is the
 * legal seller, and calculates/collects/remits tax across 190+ jurisdictions. It is **product-based**
 * (real product ids), so it slots into the `priceId`-centric {@link PaymentAdapter} directly: checkout
 * sessions return a hosted URL, subscriptions are first-class objects (cancel / pause / resume /
 * upgrade), and `customers.generateBillingLinks` gives a genuine hosted billing portal. Refunds are
 * handled from the Creem dashboard (no SDK endpoint), so `refundPayment` throws; manual authorize /
 * capture also throw (Creem owns the money movement).
 *
 * Takes a loader for a structural `CreemClientLike` (so this package never imports the `creem` SDK);
 * pass `async () => new (await import("creem")).Creem({ apiKey })` from the app. It runs on the
 * first provider call, keeping the SDK out of the Worker's startup graph. Webhooks are verified with
 * the `creem-signature` HMAC-SHA256 scheme via {@link verifyCreemSignature}. Field casing varies across
 * the SDK's camelCase surface vs. raw webhook snake_case, so responses are read defensively.
 */
import type { Creem } from "creem";

import { lazyValue } from "../../../../shared/lazy-value";
import type { PaymentAdapter, WebhookInput } from "../adapter";
import { LunoraPaymentError } from "../errors";
import { asRecord, checkoutTokenFromMetadata, readAny, readAnyNumber, readBoolean, readEpochMs, readNumber, readString, referenceFromMetadata } from "../json";
import { moneyFromMinor, zeroMoney } from "../money";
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
    Subscription,
    SubscriptionPatch,
    SubscriptionState,
    WebhookAction,
} from "../types";
import { verifyCreemSignature } from "../webhook";
import makeNotSupported from "./not-supported";
import stateToEventType from "./subscription-event";

/** The "already exists" message text Creem's API is documented to return for a duplicate-email conflict. */
const ALREADY_EXISTS_PATTERN = /already exists/iu;

/**
 * The `creem` SDK surface the adapter uses, as a structural type — a real `Creem` instance satisfies
 * it without a cast. Resources are `unknown` (the adapter re-types the client as the real `Creem`
 * internally); this keeps the SDK's full type out of the published declarations.
 */
interface CreemClientLike {
    readonly checkouts: unknown;
    readonly customers: unknown;
    readonly subscriptions: unknown;
}

interface CreemAdapterOptions {
    readonly client: () => Promise<CreemClientLike> | CreemClientLike;
    readonly webhookSecret: string;
}

const PAYMENT_STATE_BY_CREEM_STATUS: Record<string, PaymentState> = {
    canceled: "canceled",
    completed: "captured",
    expired: "canceled",
    paid: "captured",
    partially_refunded: "partially_refunded",
    pending: "initiated",
    refunded: "refunded",
};

const SUBSCRIPTION_STATE_BY_CREEM_STATUS: Record<string, SubscriptionState> = {
    active: "active",
    canceled: "canceled",
    cancelled: "canceled",
    expired: "canceled",
    // SECURITY: `incomplete`/`unpaid`/`past_due` (first or a renewal payment not settled) must not map
    // to an entitling state — see the equivalent `incomplete` note in the Stripe/Polar adapters. A
    // `scheduled_cancel` subscription is still active until period end, so it entitles (the pending
    // cancellation surfaces via `cancelAtPeriodEnd`).
    incomplete: "past_due",
    paid: "active",
    past_due: "past_due",
    paused: "paused",
    scheduled_cancel: "active",
    trialing: "trialing",
    unpaid: "past_due",
};

const notSupported = makeNotSupported("creem (merchant-of-record)");

/** Creem's `updateBehavior` for each neutral {@link SubscriptionPatch.proration} choice. */
const UPDATE_BEHAVIOR_BY_PRORATION = {
    immediate: "proration-charge-immediately",
    "next-invoice": "proration-charge",
    none: "proration-none",
} as const;

/** Creem `product`/`customer` fields are either an expanded object or a bare id string. */
const idOf = (value: unknown): string | undefined => (typeof value === "string" ? value : readString(asRecord(value), "id"));

const readCheckoutUrl = (checkout: Record<string, unknown>): string => readAny(checkout, "checkout_url", "checkoutUrl") ?? "";

/** `units` is top-level on older shapes; the SDK's `SubscriptionEntity` carries it on `items[].units`. */
const readUnits = (subscription: Record<string, unknown>): number | undefined =>
    readNumber(subscription, "units") ?? readNumber(asRecord(Array.isArray(subscription.items) ? subscription.items[0] : undefined), "units");

const isCanceling = (subscription: Record<string, unknown>): boolean =>
    readEpochMs(subscription, "canceled_at", "canceledAt") !== undefined || readString(subscription, "status") === "scheduled_cancel";

/**
 * Whether a `customers.create` rejection is Creem's known duplicate-email conflict (safe to recover
 * from via an email lookup) as opposed to a network/quota/auth failure (which must propagate). The
 * real SDK's `CreemError` carries a `statusCode`, but `CreemClientLike` is a structural, injected type
 * with no guaranteed error shape — so a present `statusCode` outside Creem's documented 400/409
 * conflict range is trusted to rule the error out, and otherwise this falls back to matching the
 * "already exists" message text Creem's API is documented to return for the conflict.
 */
const isDuplicateCustomerError = (error: unknown): boolean => {
    if (!(error instanceof Error)) {
        return false;
    }

    const { statusCode } = error as { statusCode?: unknown };

    if (typeof statusCode === "number" && statusCode !== 400 && statusCode !== 409) {
        return false;
    }

    return ALREADY_EXISTS_PATTERN.test(error.message);
};

const subscriptionFromCreem = (input: unknown): Subscription => {
    const subscription = asRecord(input);
    const now = Date.now();
    const status = readString(subscription, "status") ?? "";

    return {
        cancelAtPeriodEnd: isCanceling(subscription),
        createdAt: now,
        currentPeriodEnd: readEpochMs(subscription, "current_period_end_date", "currentPeriodEndDate"),
        currentPeriodStart: readEpochMs(subscription, "current_period_start_date", "currentPeriodStartDate"),
        id: readString(subscription, "id") ?? "",
        priceId: idOf(subscription.product) ?? "",
        provider: "creem",
        quantity: readUnits(subscription) ?? 1,
        // Never fall back to the customer id: a reference the app does not know entitles nobody and
        // looks owned. Blank is the explicit orphan a later event or `checkout.completed` heals.
        referenceId: referenceFromMetadata(subscription) ?? "",
        // Fail closed: an unrecognized Creem status is treated as non-entitling `past_due`.
        state: SUBSCRIPTION_STATE_BY_CREEM_STATUS[status] ?? "past_due",
        updatedAt: now,
    };
};

/** A checkout/order carries the settled money — read it from the order when present, else the checkout. */
const checkoutToSession = (input: unknown): PaymentSession => {
    const checkout = asRecord(input);
    const now = Date.now();
    const order = asRecord(checkout.order);
    const currency = readString(order, "currency") ?? readString(checkout, "currency") ?? "usd";
    const amount = moneyFromMinor(readNumber(order, "amount") ?? readNumber(checkout, "amount") ?? 0, currency);
    const state = PAYMENT_STATE_BY_CREEM_STATUS[readString(order, "status") ?? readString(checkout, "status") ?? ""] ?? "initiated";
    const settled = state === "captured" || state === "partially_refunded" || state === "refunded";

    return {
        amount,
        capturedAmount: settled ? amount : zeroMoney(currency),
        createdAt: now,
        id: readString(checkout, "id") ?? "",
        provider: "creem",
        referenceId: referenceFromMetadata(checkout) ?? "",
        refundedAmount: state === "refunded" ? amount : zeroMoney(currency),
        state,
        updatedAt: now,
    };
};

const mapEvent = (eventId: string, eventType: string, object: Record<string, unknown>): WebhookAction => {
    const base = { eventId, provider: "creem" as const, raw: { object, type: eventType } };
    const order = asRecord(object.order);
    const currency = readString(order, "currency") ?? readString(object, "currency") ?? "usd";

    switch (eventType) {
        case "checkout.completed": {
            const amount = readNumber(order, "amount") ?? readNumber(object, "amount");

            return {
                ...base,
                amount: amount === undefined ? undefined : moneyFromMinor(amount, currency),
                customerId: idOf(object.customer),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "id"),
                subscriptionId: idOf(object.subscription),
                type: "payment.captured",
            };
        }

        case "refund.created": {
            // `RefundEntity.status` is pending | requiresAction | succeeded | failed | canceled, and
            // Creem documents `pending`/`requiresAction` as non-terminal processing states — so this
            // event alone does not mean money moved. Booking one leaves the ledger claiming a refund
            // the customer never received, and the facade's over-refund guard then rejects every later
            // attempt to issue it for real.
            //
            // Creem ships no `refund.updated`/`refund.succeeded` event, so a refund that settles AFTER
            // this event is not observable from here — and `checkoutToSession` cannot recover it
            // either (Creem's order/checkout carry no refunded total), so reconcile will not heal it.
            // A ledger that lags is still the lesser error: over-stating it is unrecoverable, because
            // it locks out the refund that would have corrected it.
            if (readString(object, "status") !== "succeeded") {
                return { ...base, type: "unhandled" };
            }

            // Creem's refund object is flat: the amount lives in `refund_amount`/`refund_currency`
            // (not `amount`), and it references the original payment via a nested `transaction`
            // (fallback `subscription`), not an `order`. Read those first, keeping the legacy fields
            // as defensive fallbacks. Each event carries this single refund's amount, so the sync
            // layer's default "delta" interpretation is correct.
            const amount = readAnyNumber(object, "refund_amount", "refundAmount", "amount") ?? readNumber(order, "amount");
            const refundCurrency = readAny(object, "refund_currency", "refundCurrency") ?? currency;

            return {
                ...base,
                amount: amount === undefined ? undefined : moneyFromMinor(amount, refundCurrency),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                // The event object IS the refund, so its `id` is this refund's id: the sync layer counts
                // the refund once by it, and refuses a delta without one.
                refundId: readString(object, "id"),
                // Key on the CHECKOUT id: `checkout.completed` writes the row under
                // `CheckoutEntity.id` (see `checkoutToSession`) and `getPaymentStatus` retrieves the
                // same id from `checkouts.retrieve`, so that is the only id a Creem payment row ever
                // has. `RefundEntity.transaction` is required while `checkout` is optional, so
                // reading `transaction` first always won and keyed every dashboard refund to a
                // `TransactionEntity.id` — a row that does not exist. The remaining reads are
                // fallbacks for a refund that carries no checkout at all; they orphan either way,
                // but they keep a stable key instead of falling through to the refund's own id.
                sessionId: idOf(object.checkout) ?? idOf(object.transaction) ?? idOf(object.subscription) ?? idOf(object.order) ?? readString(object, "id"),
                type: "payment.refunded",
            };
        }

        case "subscription.active":
        case "subscription.canceled":
        case "subscription.expired":
        case "subscription.paid":
        case "subscription.past_due":
        case "subscription.paused":
        case "subscription.scheduled_cancel":
        case "subscription.trialing":
        case "subscription.unpaid":
        case "subscription.update": {
            // The event name is authoritative where Creem's `SubscriptionStatus` cannot say it: there is
            // no `expired` member, so an expired subscription's payload may still read `active`.
            let status = readString(object, "status");

            if (eventType === "subscription.scheduled_cancel") {
                status = "scheduled_cancel";
            } else if (eventType === "subscription.expired") {
                status = "canceled";
            }

            return {
                ...base,
                cancelAtPeriodEnd: readBoolean(object, "cancel_at_period_end") ?? isCanceling(object),
                currentPeriodEnd: readEpochMs(object, "current_period_end_date", "currentPeriodEndDate"),
                currentPeriodStart: readEpochMs(object, "current_period_start_date", "currentPeriodStartDate"),
                customerId: idOf(object.customer),
                priceId: idOf(object.product),
                // Creem copies the checkout's metadata onto the subscription it creates. Without it the
                // row is stored orphaned and `checkout.completed` (which carries both the reference and
                // the subscription id) adopts it — never the customer id, which no app reference matches.
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                subscriptionId: readString(object, "id"),
                // Fail closed before `stateToEventType` — an unmapped status must not degrade to a
                // state-preserving metadata patch.
                type: stateToEventType(SUBSCRIPTION_STATE_BY_CREEM_STATUS[status ?? ""] ?? "past_due"),
            };
        }

        default: {
            // dispute.created and any future event families — no state transition here.
            return { ...base, type: "unhandled" };
        }
    }
};

export const createCreemAdapter = (options: CreemAdapterOptions): PaymentAdapter => {
    const { webhookSecret } = options;
    // Use the loaded client as the real `Creem` internally so every call is checked against the SDK.
    const loadClient = lazyValue(async () => (await options.client()) as unknown as Creem);

    return {
        // Creem is a Merchant-of-Record: it moves the money, so there is no manual payment-intent flow.
        cancelPayment: () => notSupported("manual payment cancellation"),

        cancelSubscription: async (subscriptionId, cancelOptions) => {
            const client = await loadClient();

            // Creem supports both immediate and period-end cancellation via `mode`; omitting it defers
            // to the store's configured default, so pass it explicitly. Default (no `atPeriodEnd`) is
            // immediate, matching the other adapters. Creem reports the resulting state, which we return.
            return subscriptionFromCreem(
                await client.subscriptions.cancel({
                    cancelSubscriptionRequestEntity: { mode: cancelOptions?.atPeriodEnd === true ? "scheduled" : "immediate" },
                    id: subscriptionId,
                }),
            );
        },

        capabilities: { affiliateCode: true, checkoutExpiry: false, merchantOfRecord: true, portal: true, referenceSource: "metadata", usageMetering: false },

        capturePayment: (_input: CaptureInput) => notSupported("manual capture"),

        createCheckout: async (input: CheckoutInput): Promise<CheckoutResult> => {
            const client = await loadClient();

            const checkout = await client.checkouts.create({
                // Credits the sale to the partner who owns the code; Creem refuses a code that is invalid, inactive or another store's.
                ...(input.affiliateCode === undefined ? {} : { affiliateCode: input.affiliateCode }),
                // Creem has no cancel URL, so `input.cancelUrl` has nowhere to go.
                // No customer id means this reference's email already belongs to another reference's
                // Creem customer (see `getOrCreateCustomer`). Do NOT prefill that email: Creem would
                // attach the purchase to the other reference's customer, and that reference's billing
                // portal would then list and manage this subscription. The buyer enters an email.
                customer: input.customerId ? { id: input.customerId } : undefined,
                // Pin the framework-controlled `checkoutToken` and `referenceId` LAST so caller metadata can never override them.
                metadata: { ...input.metadata, checkoutToken: input.checkoutToken, referenceId: input.referenceId },
                productId: input.priceId,
                requestId: input.idempotencyKey,
                successUrl: input.successUrl,
                units: input.quantity,
            });

            return { id: readString(checkout, "id") ?? "", provider: "creem", url: readCheckoutUrl(checkout) };
        },

        createPortalSession: async (input: PortalInput) => {
            const client = await loadClient();

            // Creem's hosted portal is customer-wide, and Creem keeps one customer per email, so a
            // customer can hold another reference's subscription (the same person paying for a second
            // org). Opening it would let this reference see and cancel that one: refuse instead, and
            // manage those subscriptions in-app through the per-reference facade calls. Subscriptions
            // without a recorded reference (created outside this app) do not block.
            for (let page = 1; ; page += 1) {
                // eslint-disable-next-line no-await-in-loop -- pages are fetched in order until one names another owner
                const { items, pagination } = await client.customers.listSubscriptions({ id: input.customerId, pageNumber: page, pageSize: 100 });
                const foreign = items.find((subscription) => {
                    const owner = referenceFromMetadata(asRecord(subscription));

                    return owner !== undefined && owner !== "" && owner !== input.referenceId;
                });

                if (foreign !== undefined) {
                    throw new LunoraPaymentError(
                        "FORBIDDEN",
                        `the Creem billing portal for this customer would expose a subscription owned by another reference; manage it in-app instead`,
                    );
                }

                if (pagination.nextPage === null) {
                    break;
                }
            }

            const link = await client.customers.generateBillingLinks({ customerId: input.customerId });

            return { url: readAny(link, "customer_portal_link", "customerPortalLink") ?? "" };
        },

        getOrCreateCustomer: async (ref: CustomerRef): Promise<Customer | undefined> => {
            const client = await loadClient();

            const toCustomer = (record: Record<string, unknown>): Customer => {
                return {
                    createdAt: Date.now(),
                    email: readString(record, "email") ?? ref.email,
                    id: readString(record, "id") ?? "",
                    provider: "creem",
                    referenceId: ref.referenceId,
                };
            };

            // Creem's `customers.create` is NOT idempotent by email — it returns 400 when a customer with
            // that email already exists, so a retried/raced first checkout would fail. Recover by looking
            // the existing customer up by email (`customers.retrieve({ email })`).
            // The facade also gates this behind a store lookup first.
            try {
                return toCustomer(
                    asRecord(
                        await client.customers.create({
                            email: requireCustomerEmail("creem", ref),
                            externalId: ref.referenceId,
                            // Pin the framework-controlled `referenceId` LAST so caller metadata can never
                            // override it (same pattern as `createCheckout`). The recovery path below looks
                            // up by email, so it verifies this before ever adopting a retrieved customer.
                            metadata: { ...ref.metadata, referenceId: ref.referenceId },
                            name: ref.metadata?.name ?? ref.referenceId,
                        }),
                    ),
                );
            } catch (error) {
                // Only the known duplicate-email conflict is recoverable by an email lookup — a network
                // blip, quota error, or auth failure must propagate, not get reinterpreted as "go find the
                // existing customer" (which could silently adopt an unrelated one).
                if (ref.email !== undefined && isDuplicateCustomerError(error)) {
                    const existing = asRecord(await client.customers.retrieve({ email: ref.email }));
                    const existingReferenceId = referenceFromMetadata(existing);

                    // SECURITY: never bind this reference to a Creem customer minted for a DIFFERENT
                    // reference just because they share an email (two orgs/users can legitimately share
                    // one inbox, and the email is caller-supplied). `createPortalSession` builds the hosted
                    // billing link from `customerId` alone, so adopting it would let one reference's portal
                    // expose another's subscriptions, invoices, and payment methods. But one person paying
                    // under two references (a personal plan and their org's) is normal, so don't throw:
                    // report "no customer of its own" and the checkout starts unbound and un-prefilled
                    // (subscriptions are attributed by checkout metadata, not by customer).
                    if (existingReferenceId !== ref.referenceId) {
                        return undefined;
                    }

                    return toCustomer(existing);
                }

                throw error;
            }
        },

        getPaymentStatus: async (sessionId) => {
            const client = await loadClient();

            return checkoutToSession(await client.checkouts.retrieve({ checkoutId: sessionId }));
        },

        getSubscriptionStatus: async (subscriptionId) => {
            const client = await loadClient();

            return subscriptionFromCreem(await client.subscriptions.get({ subscriptionId }));
        },

        identifier: "creem",

        parseWebhook: async ({ headers, payload }: WebhookInput): Promise<WebhookAction> => {
            await verifyCreemSignature({ payload, secret: webhookSecret, signature: headers.get("creem-signature") ?? "" });

            const event = asRecord(JSON.parse(payload));

            // Same multi-casing fallback as `eventType` below — Creem's `id` field name has drifted
            // across SDK/webhook versions too. `?? ""` here is only to satisfy `mapEvent`'s `string`
            // parameter (WebhookAction.eventId is non-optional) — it is NOT a "safe default": a blank
            // id still flows through as `eventId: ""`, and `applyWebhookAction`'s central guard
            // (sync.ts) is what actually rejects it before it can ever reach the dedupe store.
            // `created_at` is epoch milliseconds — the unit of every event in Creem's webhook docs.
            return {
                ...mapEvent(readAny(event, "id", "event_id", "eventId") ?? "", readAny(event, "eventType", "type") ?? "", asRecord(event.object)),
                occurredAt: readEpochMs(event, "created_at", "createdAt"),
            };
        },

        // Creem refunds are issued from the dashboard; there is no SDK endpoint to initiate one.
        refundPayment: () => notSupported("programmatic refunds"),

        resumeSubscription: async (subscriptionId) => {
            const client = await loadClient();

            return subscriptionFromCreem(await client.subscriptions.resume({ id: subscriptionId }));
        },

        updateSubscription: async (subscriptionId, patch: SubscriptionPatch) => {
            const client = await loadClient();

            // `upgrade` changes the product and `update` changes item units; neither takes the other's
            // field. Two calls are not atomic, so refuse the combined patch rather than apply half of it.
            if (patch.priceId && patch.quantity !== undefined) {
                // A refusal before any request, so it is a VALIDATION_ERROR: the facade can tell nothing reached the provider.
                throw new LunoraPaymentError(
                    "VALIDATION_ERROR",
                    "creem does not support changing the plan and the quantity in one update; apply them as two updates",
                );
            }

            if (patch.quantity !== undefined && (!Number.isSafeInteger(patch.quantity) || patch.quantity < 0)) {
                throw new LunoraPaymentError(
                    "VALIDATION_ERROR",
                    `updateSubscription(): \`quantity\` must be a non-negative safe integer (got ${String(patch.quantity)})`,
                );
            }

            const updateBehavior = UPDATE_BEHAVIOR_BY_PRORATION[patch.proration ?? "immediate"];

            // A plan change is an `upgrade` to the new product. `upgrade` is un-deduped on purpose, for
            // want of anywhere to put a key: neither `UpgradeSubscriptionRequestEntity` nor Creem's
            // `RequestOptions` carries one (checkout's `requestId` has no counterpart here), so a retry
            // after an applied upgrade charges the proration again. Seat changes below are absolute, so
            // a retry of an applied one is a no-op.
            if (patch.priceId) {
                return subscriptionFromCreem(
                    await client.subscriptions.upgrade({ id: subscriptionId, upgradeSubscriptionRequestEntity: { productId: patch.priceId, updateBehavior } }),
                );
            }

            if (patch.quantity !== undefined) {
                const current = asRecord(await client.subscriptions.get({ subscriptionId }));
                const productId = idOf(current.product);
                const items = Array.isArray(current.items) ? current.items.map((item) => asRecord(item)) : [];
                // Units belong to the item for the current product; an add-on item carries its own count.
                const itemId = readString(asRecord(items.find((item) => readString(item, "productId") === productId)), "id");

                // Falling back to the unchanged subscription here would report success for a seat change
                // that never happened, which is the failure this branch exists to prevent.
                if (itemId === undefined) {
                    return notSupported("a seat change for a subscription with no item for its current product");
                }

                const subscription = subscriptionFromCreem(
                    await client.subscriptions.update({
                        id: subscriptionId,
                        updateSubscriptionRequestEntity: { items: [{ id: itemId, units: patch.quantity }], updateBehavior },
                    }),
                );

                // Confirm the unit count landed rather than trusting the call: a silent no-op would read back
                // as the old count and look like success.
                if (subscription.quantity !== patch.quantity) {
                    throw new LunoraPaymentError(
                        "PROVIDER_ERROR",
                        `creem did not apply the unit count ${String(patch.quantity)} to subscription ${subscriptionId}`,
                    );
                }

                return subscription;
            }

            return subscriptionFromCreem(await client.subscriptions.get({ subscriptionId }));
        },
    };
};

export type { CreemAdapterOptions, CreemClientLike };
