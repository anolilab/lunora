/**
 * Stripe adapter.
 *
 * Takes a loader for the `Stripe` client — `stripe` is an optional peer dependency, so the app passes
 * `async () => { const { default: Stripe } = await import("stripe"); return new Stripe(key, {
 * httpClient: Stripe.createFetchHttpClient() }); }` (the fetch HTTP client is required on workerd).
 * The loader runs on the first provider call and its client is reused, so the SDK stays out of the
 * Worker's startup graph; a failed load rejects that call and the next one retries. The loaded
 * client is typed as the small structural {@link StripeClientLike} (a real `Stripe` instance
 * satisfies it, no cast) to keep the published declarations lean; internally it is used as the real
 * `Stripe` type so every call is checked against the SDK, and webhooks are verified with the SDK's
 * own `webhooks.constructEventAsync`. Stripe amounts are already integer minor units (zero-decimal currencies included), matching money 1:1.
 */
import type { Stripe } from "stripe";

import { lazyValue } from "../../../../shared/lazy-value";
import type { PaymentAdapter, WebhookInput } from "../adapter";
import { LunoraPaymentError } from "../errors";
import { idempotencyKey } from "../idempotency";
import { asRecord, checkoutTokenFromMetadata, readBoolean, readNumber, readString, referenceFromMetadata, secondsToMs } from "../json";
import { compareMoney, moneyFromMinor, zeroMoney } from "../money";
import type {
    CaptureInput,
    CheckoutInput,
    CheckoutResult,
    Customer,
    CustomerRef,
    PaymentSession,
    PaymentState,
    PortalInput,
    RefundInput,
    ReportUsageInput,
    Subscription,
    SubscriptionPatch,
    SubscriptionState,
    WebhookAction,
} from "../types";
import { assertWebhookSecret } from "../webhook";
import stateToEventType from "./subscription-event";

/**
 * The Stripe SDK surface the adapter uses, as a structural type — a real `Stripe` instance satisfies
 * it without a cast. Resources are `unknown` here (the adapter re-types the client as the real
 * `Stripe` internally); this keeps the SDK's full type out of the published declaration files.
 */
interface StripeClientLike {
    readonly billing: unknown;
    readonly billingPortal: unknown;
    readonly checkout: unknown;
    readonly customers: unknown;
    readonly paymentIntents: unknown;
    readonly refunds: unknown;
    /** Only reached when a subscription's embedded `items` list is paginated — see `itemsComplete`. */
    readonly subscriptionItems: unknown;
    readonly subscriptions: unknown;
    readonly webhooks: unknown;
}

interface StripeAdapterOptions {
    readonly client: () => Promise<StripeClientLike> | StripeClientLike;
    readonly webhookSecret: string;
    readonly webhookToleranceSeconds?: number;
}

const PAYMENT_STATE_BY_STRIPE_STATUS: Record<string, PaymentState> = {
    canceled: "canceled",
    processing: "authorized",
    requires_action: "authorized",
    requires_capture: "authorized",
    requires_confirmation: "initiated",
    requires_payment_method: "initiated",
    succeeded: "captured",
};

const SUBSCRIPTION_STATE_BY_STRIPE_STATUS: Record<string, SubscriptionState> = {
    active: "active",
    canceled: "canceled",
    // SECURITY: `incomplete` means the FIRST payment has not succeeded (SCA
    // `requires_action` or a failed initial charge). It must NOT map to an
    // entitling state — Stripe's recommended `payment_behavior: "default_incomplete"`
    // makes `incomplete` the initial status of every new subscription, so mapping
    // it to `trialing` (which is in ACTIVE_STATES) would grant paid entitlements
    // before any payment. Reserve `trialing` for a genuine Stripe trial (status
    // `trialing`, mapped below); treat `incomplete` as non-entitling `past_due`.
    incomplete: "past_due",
    incomplete_expired: "canceled",
    past_due: "past_due",
    paused: "paused",
    trialing: "trialing",
    unpaid: "past_due",
};

const subscriptionItems = (object: Record<string, unknown>): ReadonlyArray<unknown> => {
    const items = asRecord(object.items);

    return Array.isArray(items.data) ? items.data : [];
};

const firstItem = (object: Record<string, unknown>): Record<string, unknown> => asRecord(subscriptionItems(object)[0]);

const firstPriceId = (object: Record<string, unknown>): string | undefined => readString(asRecord(firstItem(object).price), "id");

/**
 * The price ids on the embedded item page, in Stripe's item order.
 *
 * A Stripe subscription is a LIST of items: a base plan alongside an add-on or a metered price is
 * ordinary, and the customer is paying for all of them. Keeping only `items.data[0]` denied every
 * non-first price — `check({ priceId })` said no and a plan keyed on it never resolved.
 *
 * This reads one PAGE. Pair it with {@link itemsComplete} before reporting the result as the whole
 * set; `getSubscriptionStatus` fetches the rest when it isn't.
 */
const pagePriceIds = (object: Record<string, unknown>): string[] => {
    const ids: string[] = [];

    for (const item of subscriptionItems(object)) {
        const id = readString(asRecord(asRecord(item).price), "id");

        if (id !== undefined && id !== "") {
            ids.push(id);
        }
    }

    return ids;
};

/**
 * Whether `items` is the complete set rather than the first page of a longer one.
 *
 * `Subscription.items` is an `ApiList`, not a plain array: Stripe's list default is 10 per page
 * (`PaginationParams.limit`) and it sets `has_more` when there are more. So a subscription with
 * enough items embeds only its first page.
 *
 * An INCOMPLETE page must never be reported as the price set. `sync.ts` applies a reported set as a
 * wholesale replacement, so handing it a truncated one would delete the prices past the first page
 * from a row that already had them — turning this fix into the same entitlement loss it closes, just
 * at a higher item count. Every caller that cannot paginate (the webhook mapper, and the
 * cancel/resume/update responses) therefore reports no set at all and leaves the stored one standing.
 */
const itemsComplete = (object: Record<string, unknown>): boolean => readBoolean(asRecord(object.items), "has_more") !== true;

/** The full price set when the embedded list carries it, else `undefined` — never a partial set. */
const completePriceIds = (object: Record<string, unknown>): string[] | undefined => (itemsComplete(object) ? pagePriceIds(object) : undefined);

const firstQuantity = (object: Record<string, unknown>): number | undefined => readNumber(firstItem(object), "quantity");

// The current billing period moved from the top-level Subscription to the subscription item in
// Stripe API 2025-03-31.basil (`items.data[].current_period_*`). Read the item first, falling back
// to the top level for apps pinned to an older API version.
const periodMs = (object: Record<string, unknown>, key: "current_period_end" | "current_period_start"): number | undefined =>
    secondsToMs(readNumber(firstItem(object), key) ?? readNumber(object, key));

/** Normalize a Stripe PaymentIntent (typed return read defensively) into a {@link PaymentSession}. */
const intentToSession = (input: unknown): PaymentSession => {
    const intent = asRecord(input);
    const currency = readString(intent, "currency") ?? "usd";
    const amountValue = readNumber(intent, "amount") ?? 0;
    const amount = moneyFromMinor(amountValue, currency);
    const state = PAYMENT_STATE_BY_STRIPE_STATUS[readString(intent, "status") ?? ""] ?? "initiated";
    const now = Date.now();

    return {
        amount,
        capturedAmount: state === "captured" ? moneyFromMinor(readNumber(intent, "amount_received") ?? amountValue, currency) : zeroMoney(currency),
        createdAt: now,
        id: readString(intent, "id") ?? "",
        provider: "stripe",
        referenceId: referenceFromMetadata(intent) ?? "",
        refundedAmount: zeroMoney(currency),
        state,
        updatedAt: now,
    };
};

/** Normalize a Stripe Subscription (typed return read defensively) into a {@link Subscription}. */
const subscriptionFromStripe = (input: unknown): Subscription => {
    const subscription = asRecord(input);
    const now = Date.now();

    return {
        cancelAtPeriodEnd: readBoolean(subscription, "cancel_at_period_end") ?? false,
        createdAt: now,
        currentPeriodEnd: periodMs(subscription, "current_period_end"),
        currentPeriodStart: periodMs(subscription, "current_period_start"),
        id: readString(subscription, "id") ?? "",
        // Always the first item, which the first page always carries — truncation cannot move it.
        priceId: firstPriceId(subscription) ?? "",
        // Carry the whole set, not just the primary: `resolveEntitlements` tests membership here, so
        // an add-on or metered item is only granted when it is reported. Absent when the embedded
        // list is only the first page — `getSubscriptionStatus` is the one caller that can fetch
        // the rest, and it fills this in.
        priceIds: completePriceIds(subscription),
        provider: "stripe",
        quantity: firstQuantity(subscription) ?? 1,
        referenceId: referenceFromMetadata(subscription) ?? "",
        // Fail closed: an unrecognized Stripe status is treated as non-entitling `past_due`.
        state: SUBSCRIPTION_STATE_BY_STRIPE_STATUS[readString(subscription, "status") ?? ""] ?? "past_due",
        updatedAt: now,
    };
};

/**
 * One delivered event, in the shape every case mapper below takes.
 *
 * `base` is the identity every mapped action carries and spreads in; `object` is the event's data
 * object and `currency` the currency read off it. One named argument rather than three positional
 * ones, so every case lifted out of `mapEvent` — the checkout session below, the dispute after it,
 * the next — takes the same shape instead of repeating its own preamble.
 */
interface StripeEvent {
    base: Pick<WebhookAction, "eventId" | "provider" | "raw">;
    currency: string;
    object: Record<string, unknown>;
}

/**
 * The transition a completed/settled Checkout Session implies, decided by `payment_status`.
 *
 * SECURITY: money has only moved when Stripe says so. An `unpaid` session — or a missing/unknown
 * `payment_status` — must never be recorded as captured or entitling; both branches fail closed to a
 * non-entitling, still-advanceable state.
 */
const checkoutSessionAction = ({ base, currency, object }: StripeEvent): WebhookAction => {
    const paymentStatus = readString(object, "payment_status");
    const paid = paymentStatus === "paid" || paymentStatus === "no_payment_required";

    if (readString(object, "mode") === "subscription") {
        // Fail closed to a non-entitling `subscription.updated` (a no-op metadata patch); the
        // authoritative active state still arrives via `customer.subscription.*`. The session carries
        // no price: that also arrives on `customer.subscription.*`, and `sync.ts` fills it into a
        // priceless row even when those events are stamped before this one and so arrive stale.
        return {
            ...base,
            customerId: readString(object, "customer"),
            checkoutToken: checkoutTokenFromMetadata(object),
            referenceId: referenceFromMetadata(object),
            subscriptionId: readString(object, "subscription"),
            type: paid ? "subscription.active" : "subscription.updated",
        };
    }

    // Only a payment-mode session moves money. A setup session (saving a card) has no PaymentIntent
    // and settles as `no_payment_required`, so it would otherwise be recorded as a captured
    // payment with no amount. Stripe sets `mode` on every Checkout Session.
    if (readString(object, "mode") !== "payment") {
        return { ...base, type: "unhandled" };
    }

    const paymentIntentId = readString(object, "payment_intent");

    // Async payment methods can complete the session before a payment_intent id is attached.
    // Capturing under the cs_… id here and the pi_… id on the later payment_intent.succeeded would
    // create two rows for one payment — defer to payment_intent.succeeded, the authoritative
    // capture, instead.
    //
    // Only when an intent is actually coming, though: a fully discounted session settles as
    // `no_payment_required` and Stripe creates NO PaymentIntent for it, so deferring would drop the
    // order entirely and an app fulfilling off `payment_sessions` would silently stop serving free
    // orders. Those keep the cs_… id — the only id that payment ever has.
    if (paymentIntentId === undefined && paymentStatus !== "no_payment_required") {
        return { ...base, type: "unhandled" };
    }

    const amountTotal = readNumber(object, "amount_total");

    return {
        ...base,
        amount: amountTotal === undefined ? undefined : moneyFromMinor(amountTotal, currency),
        customerId: readString(object, "customer"),
        checkoutToken: checkoutTokenFromMetadata(object),
        referenceId: referenceFromMetadata(object),
        sessionId: paymentIntentId ?? readString(object, "id"),
        // An unsettled session is `authorized`, the same state a `processing` PaymentIntent maps to —
        // so `reconcile` agrees with the webhook — and the FSM keeps both exits open from there
        // (`capture` on settlement, `fail` on a return). Recording it as captured is the one thing
        // that cannot be undone: `captured` has no `fail` edge, by design, so a returned debit would
        // leave the row captured forever.
        type: paid ? "payment.captured" : "payment.authorized",
    };
};

/**
 * The transition a closed dispute implies — a reversal only when the chargeback was LOST.
 *
 * On Stripe nothing else reports that loss: Stripe is not merchant-of-record, so the merchant loses
 * the money, yet the PaymentIntent stays `succeeded` and no refund is created — `charge.refunded`
 * never fires and `reconcile` reads the intent as `captured` forever. Record it as a refund so a
 * customer who charges back does not stay entitled. Every other outcome moves no money on its own: a
 * won/`warning_closed` dispute leaves the capture standing, and the provisional
 * `funds_withdrawn`/`funds_reinstated` pair nets to zero (both fall through to `unhandled`).
 */
const disputeClosedAction = ({ base, currency, object }: StripeEvent): WebhookAction => {
    if (readString(object, "status") !== "lost") {
        return { ...base, type: "unhandled" };
    }

    return {
        ...base,
        // The disputed amount, which can be less than the charge (partial dispute, currency drift).
        // It is this event's own delta, not a cumulative total, so the default `"delta"` kind applies
        // — as with the `charge.refunded` total it may follow.
        amount: moneyFromMinor(readNumber(object, "amount") ?? 0, currency),
        checkoutToken: checkoutTokenFromMetadata(object),
        referenceId: referenceFromMetadata(object),
        // The dispute id names the reversal on the row as a refund id names a refund; it never equals
        // one, so the reversal is never mistaken for a refund already booked — see `sync.ts`.
        refundId: readString(object, "id"),
        reversal: "dispute",
        // Payment rows are keyed on the PaymentIntent id. A dispute on a charge with no intent
        // (legacy Charges API) has nothing to reverse here and no-ops as `unhandled`.
        sessionId: readString(object, "payment_intent"),
        type: "payment.refunded",
    };
};

const mapEvent = (eventId: string, eventType: string, object: Record<string, unknown>): WebhookAction => {
    const base = { eventId, provider: "stripe" as const, raw: { object, type: eventType } };
    const currency = readString(object, "currency") ?? "usd";
    const event: StripeEvent = { base, currency, object };

    switch (eventType) {
        case "charge.dispute.closed": {
            return disputeClosedAction(event);
        }

        case "charge.refunded": {
            // Stripe's `amount_refunded` is the CUMULATIVE refunded-to-date total (it already sums
            // every prior partial refund), not this event's delta. Tag it `"absolute"` so the sync
            // layer sets — rather than adds — the running refunded total and never over-counts.
            return {
                ...base,
                amount: moneyFromMinor(readNumber(object, "amount_refunded") ?? 0, currency),
                amountKind: "absolute",
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "payment_intent") ?? readString(object, "id"),
                type: "payment.refunded",
            };
        }

        case "checkout.session.async_payment_failed": {
            // The delayed debit was returned. For a payment the provisional `authorized` row fails;
            // for a subscription the invoice behind the checkout never settled, so demote it to the
            // non-entitling `past_due` and raise the dunning signal. A row already `past_due` (the
            // usual case — `customer.subscription.created` arrives `incomplete`) is a no-op report.
            if (readString(object, "mode") === "subscription") {
                return {
                    ...base,
                    customerId: readString(object, "customer"),
                    checkoutToken: checkoutTokenFromMetadata(object),
                    referenceId: referenceFromMetadata(object),
                    subscriptionId: readString(object, "subscription"),
                    type: "subscription.past_due",
                };
            }

            return {
                ...base,
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "payment_intent") ?? readString(object, "id"),
                type: "payment.failed",
            };
        }

        // A delayed-notification method (SEPA debit, ACH, Boleto, OXXO, Konbini) completes the
        // session BEFORE the money settles — `payment_status: "unpaid"`, PaymentIntent `processing` —
        // and settlement is signalled days later by `async_payment_succeeded` / `async_payment_failed`.
        // Both settlement events carry the same Checkout Session object as `completed`, so they share
        // this mapping and `payment_status` decides the transition for all three.
        case "checkout.session.async_payment_succeeded":
        case "checkout.session.completed": {
            return checkoutSessionAction(event);
        }

        case "customer.subscription.created":
        case "customer.subscription.updated": {
            return {
                ...base,
                cancelAtPeriodEnd: readBoolean(object, "cancel_at_period_end"),
                currentPeriodEnd: periodMs(object, "current_period_end"),
                currentPeriodStart: periodMs(object, "current_period_start"),
                customerId: readString(object, "customer"),
                priceId: firstPriceId(object),
                // Absent when the event embeds only the first page of a longer item list: a webhook
                // cannot paginate, and a partial set would DELETE the prices past page one from the
                // stored row (`sync.ts` replaces wholesale). The stored set stands until the next
                // reconcile sweep, which can fetch the rest.
                priceIds: completePriceIds(object),
                quantity: firstQuantity(object),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                subscriptionId: readString(object, "id"),
                // Fail closed BEFORE `stateToEventType`: an unmapped status reaching it as `undefined`
                // degrades to `subscription.updated`, a metadata patch that PRESERVES an existing
                // `active` row — the same fail-open the snapshot mapper above closes.
                type: stateToEventType(SUBSCRIPTION_STATE_BY_STRIPE_STATUS[readString(object, "status") ?? ""] ?? "past_due"),
            };
        }

        case "customer.subscription.deleted": {
            return {
                ...base,
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                subscriptionId: readString(object, "id"),
                type: "subscription.canceled",
            };
        }

        case "payment_intent.amount_capturable_updated": {
            return {
                ...base,
                amount: moneyFromMinor(readNumber(object, "amount") ?? 0, currency),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "id"),
                type: "payment.authorized",
            };
        }

        case "payment_intent.payment_failed": {
            return {
                ...base,
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "id"),
                type: "payment.failed",
            };
        }

        case "payment_intent.succeeded": {
            return {
                ...base,
                amount: moneyFromMinor(readNumber(object, "amount_received") ?? readNumber(object, "amount") ?? 0, currency),
                customerId: readString(object, "customer"),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "id"),
                type: "payment.captured",
            };
        }

        default: {
            return { ...base, type: "unhandled" };
        }
    }
};

// Checkout keys are derived from the request, so a repeat of a finished checkout inside Stripe's
// idempotency window can be answered with that earlier session. Only an `open` session is payable,
// so the session's current `status` (typed by the SDK, read fresh) identifies it; the replay header
// is not relied on.
const isFinishedSession = (session: Stripe.Checkout.Session): boolean => session.status === "complete" || session.status === "expired";

// The SDK has no error subtype or code for a timestamp outside the tolerance window: it raises the
// same signature-verification error as a bad HMAC and only the message tells them apart. Pinned
// by a test against the real SDK so an upgrade that rewords it fails loudly.
const isStaleTimestamp = (error: unknown): boolean => error instanceof Error && error.message === "Timestamp outside the tolerance zone";

export const createStripeAdapter = (options: StripeAdapterOptions): PaymentAdapter => {
    const { webhookSecret } = options;
    // Use the loaded client as the real `Stripe` internally so every call below is checked against
    // the SDK (drift-proof), while the public `client` param stays the lean structural shim.
    const loadClient = lazyValue(async () => (await options.client()) as unknown as Stripe);

    return {
        cancelPayment: async (sessionId, paymentOptions) => {
            const client = await loadClient();

            const intent = await client.paymentIntents.cancel(sessionId, undefined, { idempotencyKey: paymentOptions?.idempotencyKey });

            return intentToSession(intent);
        },

        cancelSubscription: async (subscriptionId, cancelOptions) => {
            const client = await loadClient();

            const subscription = cancelOptions?.atPeriodEnd
                ? await client.subscriptions.update(subscriptionId, { cancel_at_period_end: true }, { idempotencyKey: cancelOptions.idempotencyKey })
                : await client.subscriptions.cancel(subscriptionId, undefined, { idempotencyKey: cancelOptions?.idempotencyKey });

            return subscriptionFromStripe(subscription);
        },

        capabilities: { affiliateCode: false, checkoutExpiry: true, merchantOfRecord: false, portal: true, referenceSource: "metadata", usageMetering: true },

        capturePayment: async (input: CaptureInput) => {
            const client = await loadClient();

            const intent = await client.paymentIntents.capture(
                input.sessionId,
                input.amount ? { amount_to_capture: Number(input.amount.minorUnits) } : undefined,
                { idempotencyKey: input.idempotencyKey },
            );

            return intentToSession(intent);
        },

        createCheckout: async (input: CheckoutInput): Promise<CheckoutResult> => {
            const client = await loadClient();

            const params: Stripe.Checkout.SessionCreateParams = {
                cancel_url: input.cancelUrl,
                // Sent for dashboard correlation only and never read back as the owner: on a Payment Link or
                // pricing table the buyer sets `client_reference_id` from the URL.
                client_reference_id: input.referenceId,
                customer: input.customerId,
                expires_at: input.expiresAt === undefined ? undefined : Math.floor(input.expiresAt / 1000),
                line_items: [{ price: input.priceId, quantity: input.quantity ?? 1 }],
                // Pin the framework-controlled `checkoutToken` and `referenceId` LAST so caller metadata can never override them.
                metadata: { ...input.metadata, checkoutToken: input.checkoutToken, referenceId: input.referenceId },
                mode: input.mode,
                // The PaymentIntent needs the reference too: `payment_intent.succeeded` can land
                // before `checkout.session.completed` and is mapped from the intent alone.
                payment_intent_data:
                    input.mode === "payment"
                        ? { metadata: { ...input.metadata, checkoutToken: input.checkoutToken, referenceId: input.referenceId } }
                        : undefined,
                subscription_data:
                    input.mode === "subscription" ? { metadata: { checkoutToken: input.checkoutToken, referenceId: input.referenceId } } : undefined,
                success_url: input.successUrl,
            };

            let session = await client.checkout.sessions.create(params, { idempotencyKey: input.idempotencyKey });

            // A replay returns the body Stripe stored at creation, whose status is still `open`
            // after the customer finished; only a fresh read shows the session's current status.
            if (input.idempotencyKey !== undefined && isFinishedSession(await client.checkout.sessions.retrieve(session.id))) {
                // The retry key embeds the replayed session id: a double-click after the first session
                // finished still collapses onto one new session, and no clock is needed.
                session = await client.checkout.sessions.create(params, { idempotencyKey: `${input.idempotencyKey}:${session.id}` });

                if (isFinishedSession(await client.checkout.sessions.retrieve(session.id))) {
                    throw new LunoraPaymentError(
                        "PROVIDER_ERROR",
                        "stripe replayed a finished checkout session for this request twice; pass a distinct idempotencyKey to start a new one",
                    );
                }
            }

            return { id: session.id, provider: "stripe", url: session.url ?? "" };
        },

        createPortalSession: async (input: PortalInput) => {
            const client = await loadClient();

            // repo-rule-disable-next-line payment-without-idempotency-key -- a portal link moves no money, so a second one is harmless
            const session = await client.billingPortal.sessions.create({ customer: input.customerId, return_url: input.returnUrl });

            return { url: session.url };
        },

        getOrCreateCustomer: async (ref: CustomerRef): Promise<Customer> => {
            const client = await loadClient();

            const customer = await client.customers.create(
                { email: ref.email, metadata: { ...ref.metadata, referenceId: ref.referenceId } },
                { idempotencyKey: idempotencyKey("customer", "stripe", ref.referenceId) },
            );

            return { createdAt: Date.now(), email: customer.email ?? undefined, id: customer.id, provider: "stripe", referenceId: ref.referenceId };
        },

        getPaymentStatus: async (sessionId) => {
            const client = await loadClient();

            return intentToSession(await client.paymentIntents.retrieve(sessionId));
        },

        getSubscriptionStatus: async (subscriptionId) => {
            const client = await loadClient();

            const raw = await client.subscriptions.retrieve(subscriptionId);
            const subscription = subscriptionFromStripe(raw);

            if (subscription.priceIds !== undefined) {
                return subscription;
            }

            // Only here — when the retrieve embedded `has_more: true` — does this cost a second
            // round-trip. `limit: 100` is the endpoint's maximum, so one request covers any
            // subscription in practice; the async iterator pages further only if one ever exceeds
            // it, and stops as soon as Stripe reports no more.
            const priceIds: string[] = [];

            for await (const item of client.subscriptionItems.list({ limit: 100, subscription: subscriptionId })) {
                const priceId = readString(asRecord(asRecord(item).price), "id");

                if (priceId !== undefined && priceId !== "") {
                    priceIds.push(priceId);
                }
            }

            return { ...subscription, priceIds };
        },

        identifier: "stripe",

        parseWebhook: async ({ headers, payload }: WebhookInput): Promise<WebhookAction> => {
            // The Stripe SDK does not check the secret itself, so a bound-but-empty
            // `STRIPE_WEBHOOK_SECRET` would verify against an attacker-known zero-length key.
            assertWebhookSecret(webhookSecret);

            const client = await loadClient();
            const signatureHeader = headers.get("stripe-signature") ?? "";

            let event: Stripe.Event;

            try {
                // The SDK's own verification: HMAC over the raw body + timestamp tolerance. It selects
                // its crypto provider from the loaded platform build — SubtleCrypto (WebCrypto) on
                // workerd, Node crypto on Node — so no explicit provider (or value `import`) is needed.
                event = await client.webhooks.constructEventAsync(payload, signatureHeader, webhookSecret, options.webhookToleranceSeconds);
            } catch (error) {
                const message = error instanceof Error ? error.message : "invalid webhook signature";

                throw new LunoraPaymentError(isStaleTimestamp(error) ? "WEBHOOK_TIMESTAMP_INVALID" : "WEBHOOK_SIGNATURE_INVALID", message);
            }

            const object = asRecord(asRecord(event.data).object);

            // `event.created` is Unix seconds.
            return { ...mapEvent(event.id, event.type, object), occurredAt: secondsToMs(readNumber(asRecord(event), "created")) };
        },

        refundPayment: async (input: RefundInput) => {
            const client = await loadClient();

            const refund = await client.refunds.create(
                {
                    amount: input.amount ? Number(input.amount.minorUnits) : undefined,
                    payment_intent: input.sessionId,
                    reason: input.reason,
                },
                { idempotencyKey: input.idempotencyKey },
            );

            // Expand the charge for its cumulative `amount_refunded` — the same total `charge.refunded`
            // reports, which may already have booked this refund by the time we return.
            const intent = await client.paymentIntents.retrieve(input.sessionId, { expand: ["latest_charge"] });
            const session = intentToSession(intent);
            const refundedAmount = input.amount ?? session.capturedAmount;
            const charge = asRecord(intent.latest_charge);
            const amountRefunded = readNumber(charge, "amount_refunded");
            const partial = input.amount !== undefined && compareMoney(input.amount, session.capturedAmount) < 0;

            // Not every Stripe refund settles synchronously (`pending`, `requires_action`, …); the
            // facade holds its ledger back until `charge.refunded` confirms one that has not.
            return {
                ...session,
                pending: refund.status !== "succeeded",
                refundedAmount,
                refundId: refund.id,
                refundedTotal:
                    amountRefunded === undefined
                        ? undefined
                        : moneyFromMinor(amountRefunded, readString(charge, "currency") ?? session.capturedAmount.currency),
                state: partial ? "partially_refunded" : "refunded",
            };
        },

        reportUsage: async (input: ReportUsageInput) => {
            // Stripe attributes a meter event only by `stripe_customer_id`; with no customer the event cannot
            // be billed to anyone, and the facade marks any forwarded row reported, so refuse before the call
            // and leave the row for a later sweep.
            if (input.customerId === undefined || input.customerId.trim() === "") {
                throw new LunoraPaymentError(
                    "NOT_FOUND",
                    `stripe usage for reference "${input.referenceId}" has no Stripe customer to bill; it stays unreported until one exists`,
                );
            }

            const client = await loadClient();

            // Stripe v2 Meter Events: `event_name` is the meter, `value` a string, `identifier`
            // dedupes within the meter's aggregation window. Keyed on the Stripe customer id.
            // repo-rule-disable-next-line payment-without-idempotency-key -- Stripe drops a repeated event by its `identifier`, which is the idempotency key
            await client.billing.meterEvents.create(
                {
                    event_name: input.featureId,
                    identifier: input.idempotencyKey,
                    payload: { stripe_customer_id: input.customerId, value: String(input.quantity) },
                    timestamp: input.timestamp === undefined ? undefined : Math.floor(input.timestamp / 1000),
                },
                { idempotencyKey: input.idempotencyKey },
            );
        },

        resumeSubscription: async (subscriptionId, resumeOptions) => {
            const client = await loadClient();

            // No derived default key: this sets absolute state, so a plain retry is already idempotent,
            // while a stable key would make cancel → resume → cancel → resume inside Stripe's 24h window
            // replay the first resume's cached response and silently leave the second cancel standing.
            const subscription = await client.subscriptions.update(
                subscriptionId,
                { cancel_at_period_end: false },
                { idempotencyKey: resumeOptions?.idempotencyKey },
            );

            return subscriptionFromStripe(subscription);
        },

        updateSubscription: async (subscriptionId, patch: SubscriptionPatch) => {
            const client = await loadClient();

            // Stripe updates price/quantity on the subscription ITEM, not the subscription root. Carry the
            // current item id so a plan-only or quantity-only patch updates the existing item in place.
            const parameters: Stripe.SubscriptionUpdateParams = {};

            if (patch.priceId !== undefined || patch.quantity !== undefined) {
                const current = await client.subscriptions.retrieve(subscriptionId);

                parameters.items = [{ id: current.items.data[0]?.id, price: patch.priceId, quantity: patch.quantity }];
            }

            // No derived default key: the update sets the item to an absolute price/quantity, so a retry
            // of an already-applied change is a no-op (no second proration). A key derived from the
            // target would make plan A → B → A inside Stripe's 24h window replay the first A response
            // and silently leave the subscription on B.
            const subscription = await client.subscriptions.update(subscriptionId, parameters, { idempotencyKey: patch.idempotencyKey });

            return subscriptionFromStripe(subscription);
        },
    };
};

export type { StripeAdapterOptions, StripeClientLike };
