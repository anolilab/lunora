/**
 * The payment store's tables, shipped as a schema extension. An app merges them with one call:
 *
 * ```ts
 * // lunora/schema.ts
 * export default defineSchema({ ... }).extend(paymentExtension);
 * ```
 *
 * Codegen resolves the extension from the installed package, so a column or index added here
 * reaches an app by upgrading `@lunora/payment` — no schema edit. Tables are namespaced with the
 * `payment` key (`payment_customers`, `payment_events`, `payment_referenceRevisions`, `payment_sessions`,
 * `payment_subscriptions`, `payment_usageEvents`), the names `PAYMENT_TABLES` in `./database-store` reads and writes.
 *
 * Money is stored as `(amountMinor: number, currency: string)` columns. A double holds every
 * integer up to 2^53 exactly — about 90 trillion dollars in cents — and the row codec in
 * `./database-store` refuses any amount that is not a safe integer, so nothing is ever rounded. A
 * number column, unlike a `v.bigint()` one, is also accepted on a `.global()` table and compares
 * numerically there. Every row carries a
 * `provider` discriminator so multiple providers can coexist during a migration. A refund is folded
 * into its `sessions` row (`refundedMinor` + a `refunded`/`partially_refunded` state, and the refund's id in
 * `bookedRefunds`), not a separate ledger table.
 */
import type { SchemaExtension, TableDefinition } from "@lunora/server";
import { defineSchemaExtension, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

const customers = defineTable({
    createdAt: v.number(),
    email: v.optional(v.string()),
    provider: v.string(),
    providerCustomerId: v.string(),
    referenceId: v.string(),
})
    // The store writes every payment table through `database.insert` with the name held in a constant. The app's advisor does not
    // scan this package, so the write path is declared here rather than read from the call sites.
    .externallyManaged()
    .index("by_provider_customer", ["provider", "providerCustomerId"], { unique: true })
    // One reference holds at most one customer per provider (Stripe and Polar each get a row).
    // Unique makes the concurrent first-checkout insert a race the database arbitrates.
    .index("by_reference", ["provider", "referenceId"], { unique: true });

const subscriptions = defineTable({
    /** Webhook event ids recorded atomically with the row write; see `PaymentStore.upsertSubscription`. */
    appliedEventIds: v.optional(v.array(v.string())),
    cancelAtPeriodEnd: v.boolean(),
    createdAt: v.number(),
    currentPeriodEnd: v.optional(v.number()),
    currentPeriodStart: v.optional(v.number()),
    // Provider time of the newest webhook applied — an older redelivery is ignored as stale.
    lastEventAt: v.optional(v.number()),
    priceId: v.string(),

    /**
     * Every price/product id the subscription bills — a Stripe subscription is a list of items, and a
     * base plan alongside an add-on or a metered price is ordinary. `priceId` stays the primary one.
     *
     * OPTIONAL, so adding it needs no backfill: a row written before this column (or by the webhook
     * path, which carries one price id) reads as absent and falls back to `[priceId]`.
     */
    priceIds: v.optional(v.array(v.string())),

    /**
     * Provider time of the stale event that filled a price the row was created without — see
     * `Subscription.priceEventAt`. OPTIONAL, so adding it needs no backfill.
     */
    priceEventAt: v.optional(v.number()),
    provider: v.string(),
    providerSubscriptionId: v.string(),
    quantity: v.number(),
    referenceId: v.string(),
    state: v.string(),

    /**
     * Bumped by every write the store makes. A reconcile writes only when the revision it read is still
     * current, so a webhook that landed in between is not overwritten. OPTIONAL, so a row written before
     * this column reads as absent, which the store treats as revision 0.
     */
    revision: v.optional(v.number()),
    updatedAt: v.number(),
})
    .externallyManaged()
    .index("by_provider_subscription", ["provider", "providerSubscriptionId"], { unique: true })
    .index("by_reference", ["referenceId"])
    // Dunning: every `past_due` subscription across references, read without scanning the
    // table — a cross-tenant admin screen has to put those first, not wherever they page in.
    .index("by_state", ["state"]);

const sessions = defineTable({
    amountMinor: v.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    /** Webhook event ids recorded atomically with the row write; see `PaymentStore.upsertPaymentSession`. */
    appliedEventIds: v.optional(v.array(v.string())),
    capturedMinor: v.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    createdAt: v.number(),
    currency: v.string(),

    /**
     * The part of `refundedMinor` that lost disputes reversed — see `PaymentSession.disputedAmount`.
     * OPTIONAL, so adding it needs no backfill: a row written before it reads as no dispute.
     */
    disputedMinor: v.optional(v.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER)),

    /**
     * The refunds counted in `refundedMinor`, by provider refund id — see `PaymentSession.bookedRefunds`. Written in
     * the same guarded write as the total, which is what makes a refund count once. OPTIONAL, so adding it needs no
     * backfill: a row written before it reads as no refund recorded.
     */
    bookedRefunds: v.optional(
        v.array(
            v.object({
                // Set on a lost dispute's entry, absent on a refund's — see `BookedRefund.reversal`.
                dispute: v.optional(v.boolean()),
                id: v.string(),
                minor: v.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
            }),
        ),
    ),
    provider: v.string(),
    providerSessionId: v.string(),
    referenceId: v.string(),
    refundedMinor: v.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    state: v.string(),
    // The provider subscription this payment started — lends its owner to an unattributed subscription row.
    subscriptionId: v.optional(v.string()),

    /**
     * Bumped by every write the store makes. A reconcile writes only when the revision it read is still
     * current, so a webhook that landed in between is not overwritten. OPTIONAL, so a row written before
     * this column reads as absent, which the store treats as revision 0.
     */
    revision: v.optional(v.number()),
    updatedAt: v.number(),
})
    .externallyManaged()
    .index("by_provider_session", ["provider", "providerSessionId"], { unique: true })
    .index("by_provider_subscription", ["provider", "subscriptionId"])
    .index("by_reference", ["referenceId"]);

// Append-only webhook log: inbound idempotency + audit + debugging.
const events = defineTable({
    claimToken: v.optional(v.string()),
    completedAt: v.optional(v.number()),
    processedAt: v.number(),
    provider: v.string(),
    providerEventId: v.string(),
    type: v.string(),
})
    .externallyManaged()
    .index("by_provider_event", ["provider", "providerEventId"], { unique: true });

// One counter per reference that orders access-granting subscription writes under `singleSubscriptionPerReference`. The
// store cannot write two subscription rows atomically, so a grant bumps this row with a conditional patch after its write:
// of two grants that read the same value only one bump lands, and the other re-checks and steps back. The unique index
// decides the race for a reference that has no row yet.
const referenceRevisions = defineTable({
    referenceId: v.string(),
    revision: v.number(),
})
    .externallyManaged()
    .index("by_reference", ["referenceId"], { unique: true });

// Append-only metered-usage ledger: `track` writes, `check` sums over the current period. The
// unique `by_idempotency` index makes recording exactly-once under concurrent/retried writes.
const usageEvents = defineTable({
    createdAt: v.number(),
    featureId: v.string(),
    idempotencyKey: v.string(),
    /** `"add"` (default when absent, incl. rows predating this column) or `"set"` — see `UsageEvent.mode`. */
    mode: v.optional(v.string()),
    provider: v.string(),
    quantity: v.number(),
    referenceId: v.string(),
    reportedToProvider: v.boolean(),
    /** Epoch ms the usage sweep may next retry this forward — see `UsageEvent.reportRetryAt`. */
    reportRetryAt: v.optional(v.number()),
})
    .externallyManaged()
    .index("by_idempotency", ["provider", "idempotencyKey"], { unique: true })
    .index("by_reference_feature_created", ["referenceId", "featureId", "createdAt"])
    .index("by_reference_created", ["referenceId", "createdAt"])
    // The usage sweep's range read: unreported rows whose `reportRetryAt` has passed, and no others.
    // The trailing columns match the sweep's tie-break order, so a page is read in index order
    // instead of sorting every due row before the limit applies.
    .index("by_provider_unreported_due", ["provider", "reportedToProvider", "reportRetryAt", "createdAt", "idempotencyKey"]);

// The table names and key stay literal so `.extend(paymentExtension)` adds exactly
// `payment_customers | … | payment_usageEvents`; row types come from codegen.
const paymentExtension: SchemaExtension<
    Record<"customers" | "events" | "referenceRevisions" | "sessions" | "subscriptions" | "usageEvents", TableDefinition>,
    "payment"
> = defineSchemaExtension("payment", {
    tables: { customers, events, referenceRevisions, sessions, subscriptions, usageEvents },
});

export default paymentExtension;
