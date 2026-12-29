/**
 * Core domain types for `@lunora/payment`.
 *
 * The provider is a stateless translator; the store owns all state. These types are the
 * provider-agnostic vocabulary every adapter normalizes onto.
 */

/**
 * ISO-4217 currency code (uppercase, 3 letters). Not enumerated — provider coverage varies.
 */
// eslint-disable-next-line sonarjs/redundant-type-aliases -- a documented semantic alias, intentional
export type CurrencyCode = string;

/**
 * Money as integer minor units + currency. Always carry the two together.
 *
 * `minorUnits` is a `bigint`, which is **not** JSON-serializable — cross the RPC/wire boundary
 * with the `toMoneyJSON` / `fromMoneyJSON` helpers (see `./money`). The database store persists it
 * as a `number` column and rejects an amount outside the safe-integer range (±(2^53 − 1)).
 */
export interface Money {
    readonly currency: CurrencyCode;
    readonly minorUnits: bigint;
}

/**
 * Stable provider identifier (Medusa-style). Ships Stripe/Polar/Autumn/Dodo plus Creem, an EU-friendly MoR,
 * and `dev`, the offline provider for local development and tests.
 */
export type ProviderId = "autumn" | "creem" | "dev" | "dodopayments" | "polar" | "stripe";

/**
 * What a provider can do — encoded in types so tax/UX assumptions aren't tribal knowledge.
 */
export interface ProviderCapabilities {
    /**
     * Honours `CheckoutRequest.affiliateCode`, crediting the sale to a partner of the provider's own affiliate programme. Optional so an
     * adapter written before it still compiles; absent reads as `false`.
     */
    readonly affiliateCode?: boolean;

    /**
     * Honours `CheckoutRequest.expiresAt`, so a hosted checkout stops being payable at a time the
     * caller sets. Optional so an adapter written before it still compiles; absent reads as `false`.
     */
    readonly checkoutExpiry?: boolean;
    /** True for Polar / Lemon Squeezy / Paddle; false for Stripe (PSP) and Autumn (runs on your own Stripe). Drives tax/invoice ownership. */
    readonly merchantOfRecord: boolean;
    /** Native hosted customer/billing portal. */
    readonly portal: boolean;

    /**
     * Where the `referenceId` this adapter reports comes from, which decides whether sync may trust it.
     *
     * `"metadata"` is checkout metadata, which a buyer can also write, on a hosted payment link or
     * pricing table that never went through `createCheckout`. Sync adopts such a reference only when
     * the event carries the {@link WebhookAction.checkoutToken} that `createCheckout` recorded for it.
     *
     * `"server"` is a value only Lunora's own server calls set (Autumn's customer id, the dev
     * simulator's records). Sync takes it as reported.
     */
    readonly referenceSource: "metadata" | "server";
    /** Usage-based / metered billing. */
    readonly usageMetering: boolean;
}

/**
 * Lifecycle state of a one-time payment session.
 */
export type PaymentState = "authorized" | "canceled" | "captured" | "failed" | "initiated" | "partially_refunded" | "refunded";

/**
 * Lifecycle state of a subscription.
 */
export type SubscriptionState = "active" | "canceled" | "past_due" | "paused" | "trialing";

export interface Customer {
    readonly createdAt: number;
    readonly email?: string;
    /** Provider-side customer id. */
    readonly id: string;
    readonly provider: ProviderId;
    /** App-side owner the customer belongs to (user / org / workspace). Opaque to this package. */
    readonly referenceId: string;
}

/** One refund counted in {@link PaymentSession.refundedAmount}, by the provider's id for it. */
export interface BookedRefund {
    readonly amount: Money;
    /** The provider's refund id, or the dispute id for a lost dispute (the two never collide). */
    readonly id: string;
    /** A lost dispute: its amount is part of {@link PaymentSession.disputedAmount}, not a refund a provider total counts. */
    readonly reversal?: "dispute";
}

export interface PaymentSession {
    readonly amount: Money;
    /** Webhook events recorded atomically as applied to this row; store-maintained replay guard. */
    readonly appliedEventIds?: ReadonlyArray<string>;

    /**
     * The refunds counted in {@link PaymentSession.refundedAmount}, oldest first; absent means none recorded. A refund
     * whose id is listed is never counted again, so a redelivered or restated refund event adds nothing. The list need
     * not sum to the total: rows written before it existed, and provider totals that name no refund, are in the total
     * and not here.
     */
    readonly bookedRefunds?: ReadonlyArray<BookedRefund>;
    readonly capturedAmount: Money;
    readonly createdAt: number;

    /**
     * The part of {@link PaymentSession.refundedAmount} that lost disputes reversed; absent means
     * none. Kept apart because every refunded total a provider reports counts refunds only, so a
     * provider total compares with the ledger only once this is added to it.
     */
    readonly disputedAmount?: Money;
    /** Provider-side payment / intent / session id. */
    readonly id: string;
    readonly provider: ProviderId;
    readonly referenceId: string;
    /** Everything reversed on this payment: refunds plus lost disputes. */
    readonly refundedAmount: Money;
    /** Store-maintained write counter, absent on rows written before it existed. Ignored on write. */
    readonly revision?: number;
    readonly state: PaymentState;

    /**
     * The provider subscription this payment started or renewed, when the event carried one. A
     * subscription row created without an owner takes this session's `referenceId`.
     */
    readonly subscriptionId?: string;
    readonly updatedAt: number;
}

export interface Subscription {
    /** Webhook events recorded atomically as applied to this row; store-maintained replay guard. */
    readonly appliedEventIds?: ReadonlyArray<string>;
    readonly cancelAtPeriodEnd: boolean;
    readonly createdAt: number;
    readonly currentPeriodEnd?: number;
    /** Start of the current billing period — the window `check` sums metered usage over. */
    readonly currentPeriodStart?: number;
    readonly id: string;

    /**
     * Provider time (epoch ms) of the newest webhook applied to this row — see
     * {@link WebhookAction.occurredAt}. An older event arriving later is ignored as `"stale"`.
     * Absent until an event that carries a time lands; `reconcile` and the facade leave it as stored.
     */
    readonly lastEventAt?: number;

    /**
     * When the stored price was established: the provider time of the stale event that filled in a price the
     * row was created without (see `lastEventAt`), or the time a current event or a `reconcile` set it. A stale
     * event newer than this may still replace it, so the row ends on the newest plan whatever order the late
     * events arrive in; a current event's or a reconcile's stamp is newer than every stale event, so none does.
     */
    readonly priceEventAt?: number;

    /** The primary (first) price/product id — `priceIds[0]`. Display and single-item plan changes. */
    readonly priceId: string;

    /**
     * EVERY price/product id the subscription bills, not just the primary one. A Stripe subscription
     * can carry an add-on or a metered price alongside the base plan, and a customer paying for one is
     * entitled to it — so entitlements test membership here (see `hasActivePrice`).
     *
     * Optional because the webhook path and any pre-existing stored row carry only `priceId`; absent
     * reads as `[priceId]`, which is exactly right for the single-item case every other provider has.
     */
    readonly priceIds?: ReadonlyArray<string>;

    readonly provider: ProviderId;
    readonly quantity: number;
    readonly referenceId: string;
    /** Store-maintained write counter, absent on rows written before it existed. Ignored on write. */
    readonly revision?: number;
    readonly state: SubscriptionState;
    readonly updatedAt: number;
}

export interface CustomerRef {
    readonly email?: string;
    readonly metadata?: Record<string, string>;
    readonly referenceId: string;
}

/**
 * What the facade's `createCheckout` takes. The provider customer is always derived from the store
 * for the authorized `referenceId`, never supplied by the caller.
 */
export interface CheckoutRequest {
    /**
     * A partner's referral code from the provider's own affiliate programme, to credit this checkout's sale to them. Refused with
     * `PROVIDER_ERROR` on an adapter whose `capabilities.affiliateCode` is false: dropping it would hand the buyer a purchase the partner
     * is never paid for.
     *
     * The code is checked by the provider, which refuses one that is invalid, inactive or another store's before it creates a checkout.
     * That refusal reaches the caller as the provider's error, so whether to start the checkout again without the code is the caller's call.
     *
     * Part of the derived idempotency key, like `expiresAt`: a checkout with another code is a new request, not a replay.
     */
    readonly affiliateCode?: string;
    /** Where an abandoned checkout returns to. Creem has no cancel URL, so its adapter ignores it. */
    readonly cancelUrl?: string;

    /**
     * Customer email, used when the reference has no provider customer yet. Some Merchant-of-Record
     * providers (e.g. Dodo Payments) require an email to mint a customer, so pass it on first checkout.
     */
    readonly email?: string;

    /**
     * When the hosted checkout stops being payable (epoch ms). Stripe accepts 30 minutes to 24
     * hours from creation. Refused with `PROVIDER_ERROR` on an adapter whose
     * `capabilities.checkoutExpiry` is false: a caller that bounds the session is relying on it.
     *
     * Part of the derived idempotency key, because the provider refuses a replayed key whose
     * parameters differ. An expiry computed from the clock therefore makes every call a new
     * request; pass your own `idempotencyKey` to collapse a retry onto the first session.
     */
    readonly expiresAt?: number;
    /** Outbound idempotency key for the provider call; auto-derived when omitted. */
    readonly idempotencyKey?: string;
    readonly metadata?: Record<string, string>;
    readonly mode: "payment" | "subscription";
    readonly priceId: string;
    readonly quantity?: number;
    readonly referenceId: string;
    readonly successUrl: string;
}

/**
 * What an adapter's `createCheckout` takes: the facade's {@link CheckoutRequest} plus the stored
 * provider customer for the reference.
 */
export interface CheckoutInput extends CheckoutRequest {
    /**
     * An unguessable token the facade recorded for this checkout's `referenceId`. An adapter whose
     * `capabilities.referenceSource` is `"metadata"` pins it under `checkoutToken` wherever it pins
     * `referenceId`, and reads it back onto {@link WebhookAction.checkoutToken}.
     */
    readonly checkoutToken: string;
    readonly customerId?: string;
}

export interface CheckoutResult {
    readonly id: string;
    readonly provider: ProviderId;
    readonly url: string;
}

/**
 * `attach` input — subscribe a reference to a plan. A thin, plan-oriented skin over
 * {@link CheckoutRequest}: `mode` defaults to `"subscription"` (the common case), so callers pass
 * just `{ referenceId, priceId, successUrl, cancelUrl }`.
 */
export interface AttachInput extends Omit<CheckoutRequest, "mode"> {
    readonly mode?: CheckoutRequest["mode"];
}

export interface PortalInput {
    readonly customerId: string;
    /** The authorized reference the portal is opened for. */
    readonly referenceId: string;
    readonly returnUrl: string;
}

/**
 * A single durable usage record — one metered event for a `(referenceId, featureId)` pair.
 */
export interface UsageEvent {
    readonly createdAt: number;
    readonly featureId: string;
    /** Caller-stable dedupe key — recording the same key twice is a no-op (exactly-once `track`). */
    readonly idempotencyKey: string;

    /**
     * How the period total absorbs this event: `"add"` (the default, and the value
     * assumed for rows written before this field existed) increments it, `"set"`
     * RESETS it to `quantity` and discards everything recorded earlier in the
     * period.
     *
     * The ledger stays append-only either way — a `"set"` is a marker, not a
     * computed delta — which is what makes `track({ mode: "set" })` safe to call
     * concurrently. `PaymentStore.sumUsage` (via `foldUsage`) applies the fold.
     */
    readonly mode?: "add" | "set";
    readonly provider: ProviderId;

    /** For `"add"`, the increment. For `"set"`, the absolute period total this event declares. */
    readonly quantity: number;
    readonly referenceId: string;
    /** Whether the event was successfully forwarded to the provider's metering API. */
    readonly reportedToProvider: boolean;

    /**
     * Epoch ms from which the reconcile sweep may retry the forward. A store stamps it when it
     * records the event (`createdAt` for an event that owes a forward, `USAGE_NEVER_DUE` for
     * one that never does), and a failed retry pushes it later, so an event that keeps failing
     * (a reference with no provider customer) steps aside for others. Absent on an event
     * recorded before stores stamped it, which the sweep treats as due from `createdAt`.
     */
    readonly reportRetryAt?: number;
}

/**
 * `track` input — record metered usage for a reference's feature.
 */
export interface TrackInput {
    readonly featureId: string;
    /** Caller-supplied dedupe key; a fresh one is generated when omitted (so each call records). */
    readonly idempotencyKey?: string;

    /**
     * `"add"` (default) increments usage by `quantity`; `"set"` reconciles the period total to `quantity`.
     *
     * Both are a single append: a `"set"` records the absolute target as a marker that the period fold
     * resets to, rather than reading the current total and appending a delta. Concurrent `"set"` calls
     * for the same reference therefore resolve last-writer-wins instead of over- or under-counting, and
     * a replayed `"set"` is idempotent — neither mode needs a serialized context or a per-reference lock.
     *
     * `"set"` reconciles the LOCAL period total only, so `track` rejects it with `VALIDATION_ERROR` on a
     * provider that meters usage upstream: those meters are additive and cannot take a period total, and
     * a set that LOWERS usage has no negative delta to forward — the provider would keep billing the
     * higher figure while the local ledger holds the lower one. Use `"add"` with a metered provider.
     */
    readonly mode?: "add" | "set";

    /**
     * Usage amount to add, or the absolute period total when `mode` is `"set"` (defaults to `1`).
     * Must be a non-negative safe integer — a negative value would drive the summed period usage
     * below zero and hand the reference an unbounded metered balance, so it is rejected.
     */
    readonly quantity?: number;
    readonly referenceId: string;
}

/**
 * Result of a `track` call.
 */
export interface TrackResult {
    /** True when this call inserted a new usage event; false when deduplicated by idempotency key. */
    readonly recorded: boolean;
    /** True when the event was forwarded to the provider's metering API. */
    readonly reportedToProvider: boolean;
}

/**
 * `check` input — is a reference allowed something right now? Pass `featureId` to check a feature
 * grant/allowance, or `priceId` to check active access to a product (one of the two is required).
 */
export interface CheckInput {
    /** Feature to check a grant/allowance for. Provide this **or** `priceId`. */
    readonly featureId?: string;
    /** Provider price/product id to check active access for. Provide this **or** `featureId`. */
    readonly priceId?: string;
    /** Units the caller intends to consume; the check passes only when this many remain (default `1`). */
    readonly quantity?: number;
    readonly referenceId: string;
}

/**
 * Result of a `check` call.
 */
export interface CheckResult {
    /** Whether the reference may consume `quantity` units of the feature right now. */
    readonly allowed: boolean;
    /** Remaining units this period (`limit - used`), for metered features only. */
    readonly balance?: number;
    /** The plan-granted cap, for metered features only. */
    readonly limit?: number;
    /** True for a boolean feature granted without a numeric cap. */
    readonly unlimited: boolean;
    /** Usage consumed this period, for metered features only. */
    readonly used?: number;
}

/**
 * One feature's resolved allowance for a reference — a {@link CheckResult} tagged with its feature.
 */
export interface FeatureBalance extends CheckResult {
    readonly featureId: string;
}

/**
 * Input the adapter forwards to the provider's metering API (Stripe Meter Events / Polar ingestion).
 */
export interface ReportUsageInput {
    /** Provider customer id, when known (Stripe meter events key on it). */
    readonly customerId?: string;
    readonly featureId: string;
    readonly idempotencyKey: string;
    readonly quantity: number;
    readonly referenceId: string;
    /** Event time in epoch ms; defaults to now at the provider. */
    readonly timestamp?: number;
}

export interface CaptureInput {
    /** Partial capture amount; full capture when omitted. */
    readonly amount?: Money;
    readonly idempotencyKey?: string;
    readonly sessionId: string;
}

export interface RefundInput {
    /** Partial refund amount; full refund when omitted. */
    readonly amount?: Money;
    readonly idempotencyKey?: string;
    readonly reason?: string;
    readonly sessionId: string;
}

/**
 * One refund on a payment as the provider reports it now — what `settlePendingRefund` reads to clear a
 * pending-refund hold whose webhook never arrived.
 */
export interface ProviderRefund {
    /** What this refund moved, tax-inclusive like the capture and the provider's refund webhook. */
    readonly amount: Money;
    /** The provider's id for the refund — the same id its refund webhook carries. */
    readonly refundId: string;

    /**
     * `pending` is every status that may still move money (Dodo `review`), and a settled refund whose
     * amount the provider left out: booking nothing for it would release the hold with the money unrecorded.
     * `failed` includes Polar's `canceled`.
     */
    readonly status: "failed" | "pending" | "succeeded";
}

/**
 * What an adapter's `refundPayment` returns: the provider-shaped session, plus the provider's own id
 * for the refund it just issued.
 */
export interface RefundResult extends PaymentSession {
    /**
     * The provider accepted the refund but has NOT moved the money yet — Dodo answers
     * `refunds.create` with `pending`/`review` and settles later via `refund.succeeded`, or never,
     * via `refund.failed`. The facade leaves its ledger untouched for one of these and lets the
     * confirming webhook carry the money, because a `refund.failed` reverses nothing. Absent (the
     * default) means the refund is already settled. Stripe reports one whenever the refund's status
     * is not yet `succeeded`.
     */
    readonly pending?: boolean;

    /** What THIS refund moved, as the provider reports it — not the session's cumulative total. */
    readonly refundedAmount: Money;

    /**
     * The provider's CUMULATIVE refunded-to-date total after this refund, when its response carries
     * one (Stripe's charge `amount_refunded`). The facade then records
     * `max(stored, refundedTotal + disputed)` rather than adding this refund to the stored total — the provider's own `charge.refunded` can
     * land mid-call and book this refund first. Absent on a per-refund (delta) provider.
     */
    readonly refundedTotal?: Money;

    /**
     * The provider's id for THIS refund — Stripe and Polar `Refund.id`, Dodo `refund_id`, the same id its refund
     * webhook carries. The facade names the refund on the row by it (`PaymentSession.bookedRefunds`), so the
     * confirming webhook adds nothing and two refunds of the same amount stay distinct. A settled refund always has
     * one; an adapter that could not read it reports the refund `pending` instead.
     */
    readonly refundId: string;
}

export interface CancelSubscriptionOptions {
    /** Cancel at period end instead of immediately. */
    readonly atPeriodEnd?: boolean;
    readonly idempotencyKey?: string;
}

export interface SubscriptionPatch {
    /**
     * Outbound idempotency key, passed through when given. Honoured by the Stripe adapter only — no
     * other provider's plan-change endpoint accepts a key at all (see the `idempotency` module
     * docblock). Omitted, the update is sent un-keyed: it sets an ABSOLUTE price/quantity, so a retry
     * of an applied change is a no-op, whereas a key derived from the target would make A → B → A
     * inside Stripe's 24h window replay the first A response and leave the subscription on B.
     */
    readonly idempotencyKey?: string;
    readonly priceId?: string;

    /**
     * How the change is billed. Honoured by the Creem adapter only; other adapters bill per their own
     * endpoint defaults. `immediate` (the default) charges the prorated difference now; `next-invoice`
     * defers it to the next invoice; `none` changes the plan or seats without billing the difference.
     */
    readonly proration?: "immediate" | "next-invoice" | "none";
    readonly quantity?: number;
}

/**
 * Normalized webhook outcome — the *core state transition* a provider event implies.
 */
export type WebhookActionType =
    | "payment.authorized"
    | "payment.captured"
    | "payment.failed"
    | "payment.refund_failed"
    | "payment.refunded"
    | "subscription.active"
    | "subscription.canceled"
    | "subscription.past_due"
    | "subscription.paused"
    | "subscription.updated"
    | "unhandled";

/**
 * How a refund action's {@link WebhookAction.amount} should be interpreted by the sync layer.
 *
 * `"delta"` is an incremental amount added to the running refunded total (Polar `refund.created`,
 * and the historical default), so multiple events accumulate. `"absolute"` is the provider's
 * cumulative refunded-to-date total (Stripe `charge.refunded` carries `amount_refunded`, which
 * already sums all prior partial refunds); the sync layer sets the refunded total to this value
 * rather than adding, so repeated partial-refund events do not over-count.
 *
 * Omitted means `"delta"`, preserving the original behavior for callers that predate this field.
 */
export type RefundAmountKind = "absolute" | "delta";

export interface WebhookAction {
    readonly amount?: Money;

    /**
     * Interpretation of {@link WebhookAction.amount} for refund actions (`payment.refunded`).
     * Defaults to `"delta"` when omitted. Ignored for non-refund actions.
     */
    readonly amountKind?: RefundAmountKind;
    readonly cancelAtPeriodEnd?: boolean;

    /**
     * The `checkoutToken` read from the same metadata as {@link WebhookAction.referenceId}. Sync
     * keeps a metadata-sourced reference only when this token is one `createCheckout` recorded for it.
     */
    readonly checkoutToken?: string;
    readonly currentPeriodEnd?: number;
    readonly currentPeriodStart?: number;
    readonly customerId?: string;
    /** Provider event id — the inbound idempotency key. */
    readonly eventId: string;

    /**
     * When the provider says the event happened (epoch ms), if its payload carries it. `sync.ts`
     * ignores a subscription event older than the last one it applied to that row, so a late
     * redelivery cannot roll a `past_due` subscription back to `active`. Absent = always applied.
     */
    readonly occurredAt?: number;
    readonly priceId?: string;

    /**
     * EVERY price/product id the subscription bills, when the adapter could establish the whole set.
     * `sync.ts` applies it as a WHOLESALE replacement, so it must be complete or absent — never a
     * subset, which would silently drop prices the stored row already had.
     *
     * `undefined` leaves the stored set standing (see {@link Subscription.priceIds}). That is the
     * single-price providers' case, and the fail-closed answer for a provider whose embedded item
     * list is paginated and whose event carries only the first page.
     */
    readonly priceIds?: ReadonlyArray<string>;
    readonly provider: ProviderId;
    readonly quantity?: number;

    /** Raw provider event, retained for the events log / debugging. */
    readonly raw?: unknown;
    readonly referenceId?: string;

    /**
     * Provider id of the refund this event reports (`payment.refunded`, `payment.refund_failed`), or the dispute id
     * for a lost dispute. A `"delta"` refund is counted once by it against `PaymentSession.bookedRefunds`, so a
     * restatement or the confirming webhook of a facade refund adds nothing; a delta without one is refused as
     * `invalid_refund_amount`. An `"absolute"` total needs none.
     */
    readonly refundId?: string;

    /**
     * Set on a `payment.refunded` whose amount is a lost dispute rather than a refund. The sync layer
     * books it into {@link PaymentSession.disputedAmount} as well as the refunded total.
     */
    readonly reversal?: "dispute";
    readonly sessionId?: string;
    readonly subscriptionId?: string;
    readonly type: WebhookActionType;
}

/**
 * Result of applying a webhook action to the store.
 */
export interface ApplyResult {
    readonly applied: boolean;
    readonly reason?:
        | "duplicate"
        | "duplicate_subscription"
        | "illegal_transition"
        | "invalid_refund_amount"
        | "ok"
        | "orphaned"
        | "processing"
        | "stale"
        | "unhandled"
        | "unstorable";
}
