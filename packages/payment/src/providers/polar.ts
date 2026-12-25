/**
 * Polar adapter.
 *
 * Polar is a Merchant-of-Record: there is no manual authorize/capture, so those throw. The public
 * `client` loads the structural {@link PolarClientLike} (a `createPolar` client from
 * `@polar-sh/sdk/2026-10` satisfies it with no cast) on the first provider call, so the SDK stays out
 * of the startup graph. Webhooks use the Standard Webhooks scheme (`webhook-id` / `webhook-timestamp`
 * / `webhook-signature`), verified by {@link verifyStandardWebhook}. Client responses and webhook
 * bodies are both Polar's snake_case wire shape, with ISO-8601 date strings.
 */
// The Polar API version this adapter speaks, and the only place it is named: request and response
// shapes are typed from this subpath. Moving it is a deliberate migration (Polar's models change per
// version), not a routine dependency bump; the app must build its client from the same subpath.
import type { models, Polar } from "@polar-sh/sdk/2026-10";

import { lazyValue } from "../../../../shared/lazy-value";
import type { PaymentAdapter, WebhookInput } from "../adapter";
import { LunoraPaymentError } from "../errors";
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
    ReportUsageInput,
    Subscription,
    SubscriptionPatch,
    SubscriptionState,
    WebhookAction,
} from "../types";
import { verifyStandardWebhook } from "../webhook";
import makeNotSupported from "./not-supported";
import stateToEventType from "./subscription-event";

/** The request argument at `index` of the SDK method `Polar[S][M]`. */
type PolarArgument<S extends keyof Polar, M extends keyof Polar[S], Index extends number = 0> = Polar[S][M] extends (...args: infer A) => unknown
    ? A[Index]
    : never;

type PolarCheckoutReply = Pick<models.Checkout, "id" | "seats" | "url">;
type PolarCustomerReply = Pick<models.Customer, "email" | "id">;
type PolarOrderReply = Pick<
    models.Order,
    "currency" | "id" | "metadata" | "net_amount" | "refundable_amount" | "refunded_amount" | "refunded_tax_amount" | "status" | "tax_amount" | "total_amount"
>;
type PolarRefundReply = Pick<models.Refund, "amount" | "id" | "status" | "tax_amount">;
type PolarSubscriptionReply = Pick<
    models.Subscription,
    "cancel_at_period_end" | "current_period_end" | "current_period_start" | "id" | "metadata" | "product_id" | "seats" | "status"
>;

/**
 * The `@polar-sh/sdk` surface the adapter uses, as a structural type a real client satisfies without a
 * cast. Request types are the SDK's own, so a field Polar makes required fails the type check here;
 * replies are narrowed to the fields the adapter reads, so a test double need not build whole models.
 */
interface PolarClientLike {
    readonly checkouts: {
        create: (body: PolarArgument<"checkouts", "create">, options?: PolarArgument<"checkouts", "create", 1>) => Promise<PolarCheckoutReply>;
    };
    readonly customers: {
        create: (body: PolarArgument<"customers", "create">, options?: PolarArgument<"customers", "create", 1>) => Promise<PolarCustomerReply>;
        getExternal: (externalId: string) => Promise<PolarCustomerReply>;
    };
    readonly customerSessions: {
        create: (
            body: PolarArgument<"customerSessions", "create">,
            options?: PolarArgument<"customerSessions", "create", 1>,
        ) => Promise<Pick<models.CustomerSession, "customer_portal_url">>;
    };
    readonly events: { ingest: (body: PolarArgument<"events", "ingest">, options?: PolarArgument<"events", "ingest", 1>) => Promise<unknown> };
    readonly orders: { get: (id: string) => Promise<PolarOrderReply> };
    readonly refunds: {
        create: (body: PolarArgument<"refunds", "create">, options?: PolarArgument<"refunds", "create", 1>) => Promise<PolarRefundReply>;
        iterList: (query: PolarArgument<"refunds", "iterList">) => AsyncIterable<Pick<models.Refund, "currency"> & PolarRefundReply>;
    };
    readonly subscriptions: {
        get: (id: string) => Promise<PolarSubscriptionReply>;
        revoke: (id: string, options?: PolarArgument<"subscriptions", "revoke", 1>) => Promise<PolarSubscriptionReply>;
        update: (
            id: string,
            body: PolarArgument<"subscriptions", "update", 1>,
            options?: PolarArgument<"subscriptions", "update", 2>,
        ) => Promise<PolarSubscriptionReply>;
    };
}

/**
 * Per-request options for every call that creates or changes something at Polar. The SDK aborts a
 * request after 5 seconds unless told otherwise, and an aborted write may still have landed: Polar's
 * refund endpoint takes no idempotency key, so a refund committed after the abort surfaces as an
 * unknown outcome the facade must hold. A generous limit (in seconds, the SDK's unit) makes that rare
 * whatever default the app's client was built with. Reads keep the client's own timeout.
 */
const WRITE_REQUEST_OPTIONS = { timeout: 30 } satisfies PolarArgument<"refunds", "create", 1>;

interface PolarAdapterOptions {
    readonly client: () => Promise<PolarClientLike> | PolarClientLike;
    readonly webhookSecret: string;
    readonly webhookToleranceSeconds?: number;
}

const PAYMENT_STATE_BY_POLAR_ORDER_STATUS: Record<string, PaymentState> = {
    draft: "initiated",
    paid: "captured",
    partially_refunded: "partially_refunded",
    pending: "initiated",
    refunded: "refunded",
    void: "canceled",
};

const SUBSCRIPTION_STATE_BY_POLAR_STATUS: Record<string, SubscriptionState> = {
    active: "active",
    canceled: "canceled",
    // SECURITY: `incomplete` (first payment not completed) must not map to an
    // entitling state — see the equivalent note in the Stripe adapter. Treat it as
    // non-entitling `past_due`; reserve `trialing` for a genuine trial.
    incomplete: "past_due",
    incomplete_expired: "canceled",
    past_due: "past_due",
    paused: "paused",
    trialing: "trialing",
    unpaid: "past_due",
};

const notSupported = makeNotSupported("polar (merchant-of-record)");

/** Polar's `RefundStatus` is pending | succeeded | failed | canceled; anything unrecognized may still move money. */
const REFUND_STATUS_BY_POLAR_STATUS: Record<string, ProviderRefund["status"]> = { canceled: "failed", failed: "failed", succeeded: "succeeded" };

/**
 * The one Polar update a patch maps to: a seat count, a plan change, or nothing. The caller reads the
 * subscription instead of sending an empty update.
 */
const polarSubscriptionUpdate = (patch: SubscriptionPatch): PolarArgument<"subscriptions", "update", 1> => {
    if (patch.quantity !== undefined) {
        return { seats: patch.quantity };
    }

    return { product_id: patch.priceId ?? "" };
};

/**
 * The seat count a checkout asks Polar for. A single unit is Polar's default, so it is left unsent and
 * the request stays byte-identical for non-seat products. Anything but a positive safe integer is refused
 * here, since the checkout facade does not validate `quantity` before the provider call.
 */
const checkoutSeats = (quantity: number | undefined): number | undefined => {
    if (quantity === undefined || quantity === 1) {
        return undefined;
    }

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new LunoraPaymentError("VALIDATION_ERROR", `polar checkout: \`quantity\` must be a positive safe integer (got ${String(quantity)})`);
    }

    return quantity;
};

/**
 * Polar applies `seats` only to seat-based prices and answers `seats: null` otherwise. A silent mismatch
 * would bill a seat count the buyer did not pick, so the checkout fails instead.
 */
const assertSeatsApplied = (checkoutId: string, requested: number | undefined, applied: number | null | undefined): void => {
    if (requested !== undefined && applied !== requested) {
        throw new LunoraPaymentError("PROVIDER_ERROR", `polar did not apply the seat count ${String(requested)} to checkout ${checkoutId}`);
    }
};

type PolarRefundReason = PolarArgument<"refunds", "create">["reason"];

/** `RefundCreate.reason` is a CLOSED enum — a free-form reason fails the SDK's validation outright. */
const POLAR_REFUND_REASONS = new Set<string>(["customer_request", "duplicate", "fraudulent", "other", "satisfaction_guarantee", "service_disruption"]);

const polarRefundReason = (reason: string | undefined): PolarRefundReason => {
    if (reason === undefined) {
        return "customer_request";
    }

    return (POLAR_REFUND_REASONS.has(reason) ? reason : "other") as PolarRefundReason;
};

/** Whether a rejection carries the HTTP status Polar answers a uniqueness conflict with (`PolarClientError.statusCode`). */
const isConflictError = (error: unknown): boolean => {
    const statusCode = error instanceof Error ? (error as { statusCode?: unknown }).statusCode : undefined;

    return statusCode === 409 || statusCode === 422;
};

/** Whether a rejection is Polar's "no such resource" answer (`PolarClientError.statusCode`). */
const isNotFoundError = (error: unknown): boolean => error instanceof Error && (error as { statusCode?: unknown }).statusCode === 404;

const subscriptionFromPolar = (input: unknown): Subscription => {
    const subscription = asRecord(input);
    const now = Date.now();

    return {
        cancelAtPeriodEnd: readBoolean(subscription, "cancel_at_period_end") ?? false,
        createdAt: now,
        currentPeriodEnd: readEpochMs(subscription, "current_period_end"),
        currentPeriodStart: readEpochMs(subscription, "current_period_start"),
        id: readString(subscription, "id") ?? "",
        priceId: readString(subscription, "product_id") ?? "",
        provider: "polar",
        // `seats` is set only on seat-based subscriptions; anything else is a single unit.
        quantity: readNumber(subscription, "seats") ?? 1,
        referenceId: referenceFromMetadata(subscription) ?? "",
        // Fail closed: an unrecognized Polar status is treated as non-entitling `past_due`.
        state: SUBSCRIPTION_STATE_BY_POLAR_STATUS[readString(subscription, "status") ?? ""] ?? "past_due",
        updatedAt: now,
    };
};

const orderToSession = (input: unknown): PaymentSession => {
    const order = asRecord(input);
    const now = Date.now();
    const currency = readString(order, "currency") ?? "usd";
    const amount = moneyFromMinor(readNumber(order, "total_amount") ?? 0, currency);
    const state = PAYMENT_STATE_BY_POLAR_ORDER_STATUS[readString(order, "status") ?? ""] ?? "initiated";
    const settled = state === "captured" || state === "partially_refunded" || state === "refunded";

    // Polar's `Order` carries the refunded total (`refunded_amount`), so read it rather than
    // inferring one. Inferring left every PARTIALLY refunded order reporting zero refunded, and
    // reconcile writes that: after a missed `refund.created` the ledger says a refunded order is
    // unrefunded, and the next `refundPayment({ sessionId })` computes the remainder as the whole
    // captured amount and asks Polar to move it a second time.
    //
    // The full-refund fallback stands for a response that omits the field: the SDK does not validate
    // responses, so a malformed one reaches this read as it came — without the fallback it would
    // regress from `amount` to zero.
    //
    // Polar's refunded fields are NET, with the tax refunded alongside: add it back so the refunded
    // total is on the same tax-inclusive basis as `total_amount`, the captured amount.
    const refundedNet = readNumber(order, "refunded_amount");
    const refundedMinor = refundedNet === undefined ? undefined : refundedNet + (readNumber(order, "refunded_tax_amount") ?? 0);
    const inferredRefund = state === "refunded" ? amount : zeroMoney(currency);

    return {
        amount,
        capturedAmount: settled ? amount : zeroMoney(currency),
        createdAt: now,
        id: readString(order, "id") ?? "",
        provider: "polar",
        // Polar copies checkout metadata onto the order, so recover the framework-pinned `referenceId`
        // rather than blanking it — a reconcile sweep would otherwise orphan the row from `by_reference`.
        referenceId: referenceFromMetadata(order) ?? "",
        refundedAmount: refundedMinor === undefined ? inferredRefund : moneyFromMinor(refundedMinor, currency),
        state,
        updatedAt: now,
    };
};

const mapEvent = (eventId: string, eventType: string, object: Record<string, unknown>): WebhookAction => {
    const base = { eventId, provider: "polar" as const, raw: { object, type: eventType } };
    const currency = readString(object, "currency") ?? "usd";

    switch (eventType) {
        case "order.created":
        case "order.paid": {
            // `order.paid` is definitionally settled. `order.created` also fires for not-yet-paid orders
            // (e.g. a pending subscription renewal), so for it require a settled `status` before emitting
            // a capture — a still-pending order is a no-op, and the later `order.paid` is the settle signal.
            if (eventType === "order.created" && PAYMENT_STATE_BY_POLAR_ORDER_STATUS[readString(object, "status") ?? ""] !== "captured") {
                return { ...base, type: "unhandled" };
            }

            return {
                ...base,
                // Raw webhook minor units go to `money()` unconverted: `BigInt()` on a fractional or
                // non-finite amount throws a bare RangeError past the adapter boundary, while `money()`
                // rejects it as a VALIDATION_ERROR the caller can actually handle.
                amount: money(readNumber(object, "total_amount") ?? readNumber(object, "amount") ?? 0, currency),
                customerId: readString(object, "customer_id"),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                sessionId: readString(object, "id"),
                subscriptionId: readString(object, "subscription_id"),
                type: "payment.captured",
            };
        }

        case "refund.created":
        case "refund.updated": {
            // Polar sends `refund.created` "regardless of status" (its own SDK says so) and
            // `RefundStatus` is pending | succeeded | failed | canceled, so the event alone does not
            // mean money moved. Booking a `pending` refund leaves the ledger claiming a refund the
            // customer never received — and, because the refunded total then equals what was asked
            // for, the facade's over-refund guard rejects every later attempt to actually issue it.
            // Wait for `succeeded`; `refund.updated` is what carries the pending → succeeded step.
            const status = readString(object, "status");

            // A terminal failure moves no money, but it is the only signal that lets a facade refund
            // still pending on this order be retried.
            if (status === "failed" || status === "canceled") {
                return { ...base, refundId: readString(object, "id"), sessionId: readString(object, "order_id"), type: "payment.refund_failed" };
            }

            if (status !== "succeeded") {
                return { ...base, type: "unhandled" };
            }

            return {
                ...base,
                // `amount` is net; the refunded tax is `tax_amount`. Captures are booked tax-inclusive
                // (`total_amount`), so the refund must be too or a full refund never zeroes the row.
                amount: money((readNumber(object, "amount") ?? 0) + (readNumber(object, "tax_amount") ?? 0), currency),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                // The event object IS the refund, so its `id` is this refund's id — the identity the
                // sync layer counts it once by, whether `refundPayment` or an earlier event booked it.
                refundId: readString(object, "id"),
                sessionId: readString(object, "order_id") ?? readString(object, "id"),
                type: "payment.refunded",
            };
        }

        case "subscription.active":
        case "subscription.canceled":
        case "subscription.created":
        case "subscription.past_due":
        case "subscription.paused":
        case "subscription.resumed":
        case "subscription.revoked":
        case "subscription.uncanceled":
        case "subscription.updated": {
            const type =
                eventType === "subscription.revoked"
                    ? "subscription.canceled"
                    : // Fail closed before `stateToEventType` — see the equivalent note in the Stripe
                      // adapter: an unmapped status must not degrade to a state-preserving metadata patch.
                      stateToEventType(SUBSCRIPTION_STATE_BY_POLAR_STATUS[readString(object, "status") ?? ""] ?? "past_due");

            return {
                ...base,
                cancelAtPeriodEnd: readBoolean(object, "cancel_at_period_end"),
                currentPeriodEnd: readEpochMs(object, "current_period_end"),
                currentPeriodStart: readEpochMs(object, "current_period_start"),
                customerId: readString(object, "customer_id"),
                priceId: readString(object, "product_id"),
                // Same reading as `subscriptionFromPolar`: a non-seat subscription carries `seats: null`, so
                // the stored quantity stands rather than being reset to 1 on every webhook.
                quantity: readNumber(object, "seats"),
                checkoutToken: checkoutTokenFromMetadata(object),
                referenceId: referenceFromMetadata(object),
                subscriptionId: readString(object, "id"),
                type,
            };
        }

        default: {
            return { ...base, type: "unhandled" };
        }
    }
};

export const createPolarAdapter = (options: PolarAdapterOptions): PaymentAdapter => {
    const { webhookSecret } = options;
    const loadClient = lazyValue(async () => options.client());

    return {
        cancelPayment: () => notSupported("manual payment cancellation"),

        cancelSubscription: async (subscriptionId, cancelOptions) => {
            const client = await loadClient();

            const subscription = cancelOptions?.atPeriodEnd
                ? await client.subscriptions.update(subscriptionId, { cancel_at_period_end: true }, WRITE_REQUEST_OPTIONS)
                : await client.subscriptions.revoke(subscriptionId, WRITE_REQUEST_OPTIONS);

            return subscriptionFromPolar(subscription);
        },

        capabilities: { affiliateCode: false, checkoutExpiry: false, merchantOfRecord: true, portal: true, referenceSource: "metadata", usageMetering: true },

        capturePayment: (_input: CaptureInput) => notSupported("manual capture"),

        createCheckout: async (input: CheckoutInput): Promise<CheckoutResult> => {
            const seats = checkoutSeats(input.quantity);
            const client = await loadClient();

            const checkout = await client.checkouts.create(
                {
                    // Bind the checkout to the customer the facade already reused/minted for this reference,
                    // else Polar mints a SECOND orphan customer at completion (leaving the stored customer
                    // with no subscription — its portal empty, its metered usage misrouted). `external_customer_id`
                    // carries our reference for the direct-adapter path; `customer_email` pre-fills when neither is known.
                    customer_email: input.customerId ? undefined : input.email,
                    customer_id: input.customerId,
                    external_customer_id: input.referenceId,
                    // Pin the framework-controlled `checkoutToken` and `referenceId` LAST so caller metadata can never override them.
                    metadata: { ...input.metadata, checkoutToken: input.checkoutToken, referenceId: input.referenceId },
                    products: [input.priceId],
                    // Polar shows a back button to this URL; map the caller's cancel URL onto it.
                    return_url: input.cancelUrl,
                    ...(seats === undefined ? {} : { seats }),
                    success_url: input.successUrl,
                },
                WRITE_REQUEST_OPTIONS,
            );

            assertSeatsApplied(checkout.id, seats, checkout.seats);

            return { id: checkout.id, provider: "polar", url: checkout.url };
        },

        createPortalSession: async (input: PortalInput) => {
            const client = await loadClient();

            const session = await client.customerSessions.create({ customer_id: input.customerId }, WRITE_REQUEST_OPTIONS);

            return { url: session.customer_portal_url };
        },

        getOrCreateCustomer: async (ref: CustomerRef): Promise<Customer> => {
            const client = await loadClient();

            // Polar requires an email to mint a customer (pass it on first checkout via `CheckoutInput.email`);
            // `type: "individual"` selects the individual variant of Polar's customer-create union.
            //
            // `external_id` is unique per organization, so a customer minted earlier for this reference
            // (a store upsert that failed after it, a raced first checkout) makes `create` fail on every
            // retry. Adopt that customer by OUR external id only — never by email, which another
            // reference could share.
            // Without an email nothing can be minted, but a customer minted earlier under this
            // external id still serves the reference: adopt it, and only refuse when there is none.
            if (typeof ref.email !== "string" || ref.email.trim() === "") {
                const existing = await client.customers.getExternal(ref.referenceId).catch((error: unknown) => {
                    if (!isNotFoundError(error)) {
                        throw error;
                    }
                });

                if (existing !== undefined) {
                    return { createdAt: Date.now(), email: existing.email ?? undefined, id: existing.id, provider: "polar", referenceId: ref.referenceId };
                }
            }

            const customer = await client.customers
                .create(
                    {
                        email: requireCustomerEmail("polar", ref),
                        external_id: ref.referenceId,
                        metadata: { ...ref.metadata, referenceId: ref.referenceId },
                        type: "individual",
                    },
                    WRITE_REQUEST_OPTIONS,
                )
                .catch(async (error: unknown) => {
                    // Only Polar's uniqueness rejection (a 422 validation error; 409 tolerated) can mean
                    // "already minted" — a network, auth or 5xx failure propagates as itself.
                    if (!isConflictError(error)) {
                        throw error;
                    }

                    return client.customers.getExternal(ref.referenceId).catch(() => {
                        throw error;
                    });
                });

            return { createdAt: Date.now(), email: customer.email ?? undefined, id: customer.id, provider: "polar", referenceId: ref.referenceId };
        },

        getPaymentStatus: async (sessionId) => {
            const client = await loadClient();

            return orderToSession(await client.orders.get(sessionId));
        },

        getSubscriptionStatus: async (subscriptionId) => {
            const client = await loadClient();

            return subscriptionFromPolar(await client.subscriptions.get(subscriptionId));
        },

        identifier: "polar",

        listRefunds: async (sessionId) => {
            const client = await loadClient();
            const refunds: ProviderRefund[] = [];

            // `iterList` fetches page after page until Polar's `max_page`, yielding single refunds.
            for await (const refund of client.refunds.iterList({ limit: 100, order_id: sessionId })) {
                refunds.push({
                    // Net plus its tax, as the refund webhook and `refundPayment` book it.
                    amount: moneyFromMinor(refund.amount + refund.tax_amount, refund.currency),
                    refundId: refund.id,
                    status: REFUND_STATUS_BY_POLAR_STATUS[refund.status] ?? "pending",
                });
            }

            return refunds;
        },

        parseWebhook: async ({ headers, payload }: WebhookInput): Promise<WebhookAction> => {
            const webhookId = headers.get("webhook-id") ?? "";

            await verifyStandardWebhook({
                // Polar keys the HMAC with the secret's UTF-8 bytes (its SDK base64-encodes the
                // secret, and the Standard Webhooks verifier decodes it straight back).
                keyEncoding: "utf8",
                payload,
                secret: webhookSecret,
                toleranceSeconds: options.webhookToleranceSeconds,
                webhookId,
                webhookSignature: headers.get("webhook-signature") ?? "",
                webhookTimestamp: headers.get("webhook-timestamp") ?? "",
            });

            const event = asRecord(JSON.parse(payload));

            // Standard Webhooks carries no body id, so the `webhook-id` header is our idempotency key.
            // The body's `timestamp` (ISO-8601) is when Polar says the event happened.
            return { ...mapEvent(webhookId, readString(event, "type") ?? "", asRecord(event.data)), occurredAt: readEpochMs(event, "timestamp") };
        },

        refundPayment: async (input) => {
            const client = await loadClient();

            // Polar refunds a NET amount and refunds the matching tax on top; the ledger (and so
            // `input.amount`) is tax-inclusive, like the `total_amount` a capture books. A full refund
            // sends what is still refundable; a partial one converts gross to net at the order's ratio.
            const order = await client.orders.get(input.sessionId);
            const currency = input.amount?.currency ?? order.currency;
            // ponytail: proportional gross→net can land a cent off Polar's own tax rounding; exact
            // would need Polar to accept a gross amount.
            const gross = order.net_amount + order.tax_amount;
            let amountMinor = order.refundable_amount;

            if (input.amount !== undefined) {
                const net = gross > 0 ? Math.round((Number(input.amount.minorUnits) * order.net_amount) / gross) : Number(input.amount.minorUnits);

                // The proportional conversion (or a remainder the ledger computed against a stale
                // total) can overshoot what Polar will still refund; never ask for more than that.
                amountMinor = Math.min(net, order.refundable_amount);
            }

            const refund = await client.refunds.create(
                { amount: amountMinor, order_id: input.sessionId, reason: polarRefundReason(input.reason) },
                WRITE_REQUEST_OPTIONS,
            );

            // What Polar actually refunded (net + its tax), not what was asked for — a full refund
            // moves the order's refundable remainder, which can differ from the ledger's gross figure.
            const refundedAmount = moneyFromMinor(refund.amount + refund.tax_amount, currency);
            // Polar's `RefundStatus` is pending | succeeded | failed | canceled, so `refunds.create`
            // answering does not mean the money moved. Report an unsettled refund as `pending` (as the
            // Dodo adapter does) so the facade holds its ledger back: a refund that later fails
            // reverses nothing, and an optimistic write would over-state the refunded total for good —
            // blocking every later legitimate refund through the facade's over-refund guard. The
            // confirming `refund.updated` carries the money once Polar settles it.
            const settled = refund.status === "succeeded";

            return {
                amount: refundedAmount,
                capturedAmount: refundedAmount,
                createdAt: Date.now(),
                id: input.sessionId,
                pending: !settled,
                provider: "polar",
                referenceId: "",
                refundedAmount,
                // The same id Polar's confirming refund event carries, which is what lets the sync
                // layer tell this refund's event from a concurrent refund of the identical amount.
                refundId: refund.id,
                state: settled ? "refunded" : "captured",
                updatedAt: Date.now(),
            };
        },

        reportUsage: async (input: ReportUsageInput) => {
            const client = await loadClient();

            // Polar event ingestion: one event per usage record, keyed to the customer by its
            // external id (the reference id we set on customer creation). Metadata carries the value.
            //
            // `external_id` is Polar's dedupe handle ("your unique identifier for this event"), so the
            // engine's idempotency key goes there: a reconcile sweep retrying a forward that already
            // landed must not meter the same usage twice — on a provider that owns entitlements, a
            // double-counted event bills the customer twice and eats their remaining allowance.
            await client.events.ingest(
                {
                    events: [
                        {
                            external_customer_id: input.referenceId,
                            external_id: input.idempotencyKey,
                            metadata: { value: input.quantity },
                            name: input.featureId,
                            timestamp: input.timestamp === undefined ? undefined : new Date(input.timestamp).toISOString(),
                        },
                    ],
                },
                WRITE_REQUEST_OPTIONS,
            );
        },

        resumeSubscription: async (subscriptionId) => {
            const client = await loadClient();

            const subscription = await client.subscriptions.update(subscriptionId, { cancel_at_period_end: false }, WRITE_REQUEST_OPTIONS);

            return subscriptionFromPolar(subscription);
        },

        updateSubscription: async (subscriptionId, patch: SubscriptionPatch) => {
            const client = await loadClient();

            // Polar's plan change (`product_id`) and seat change (`seats`) are separate update variants,
            // so one call cannot carry both. Refuse the combined patch rather than drop one half.
            if (patch.priceId !== undefined && patch.quantity !== undefined) {
                // A refusal before any request, so it is a VALIDATION_ERROR: the facade can tell nothing reached the provider.
                throw new LunoraPaymentError(
                    "VALIDATION_ERROR",
                    "polar does not support changing the plan and the quantity in one update; apply them as two updates",
                );
            }

            if (patch.quantity !== undefined && (!Number.isSafeInteger(patch.quantity) || patch.quantity < 0)) {
                throw new LunoraPaymentError(
                    "VALIDATION_ERROR",
                    `updateSubscription(): \`quantity\` must be a non-negative safe integer (got ${String(patch.quantity)})`,
                );
            }

            // Nothing to change: read the subscription rather than send an empty update.
            if (patch.priceId === undefined && patch.quantity === undefined) {
                return subscriptionFromPolar(await client.subscriptions.get(subscriptionId));
            }

            const subscription = subscriptionFromPolar(
                await client.subscriptions.update(subscriptionId, polarSubscriptionUpdate(patch), WRITE_REQUEST_OPTIONS),
            );

            // Confirm the seat count landed: a non-seat subscription answers `seats: null`, which would
            // otherwise read back as one unit and look like success.
            if (patch.quantity !== undefined && subscription.quantity !== patch.quantity) {
                throw new LunoraPaymentError(
                    "PROVIDER_ERROR",
                    `polar did not apply the seat count ${String(patch.quantity)} to subscription ${subscriptionId}`,
                );
            }

            return subscription;
        },
    };
};

export type { PolarAdapterOptions, PolarClientLike };
