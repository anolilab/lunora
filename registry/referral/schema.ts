/**
 * Referral schema extension — added by `lunora registry add referral`.
 *
 * Three tables, all unsharded, and every function in `./index` runs on the ROOT
 * shard. That is the decision to keep if you edit this file:
 *
 *   - A code has to be found before the new tenant exists, so it cannot live on
 *     a tenant's shard.
 *   - Completing a referral and rewarding it is one transaction, which a Durable
 *     Object gives and a `.global()` (D1) table does not.
 *
 * An unsharded table exists in every shard, so a call that names another
 * `shardKey` would read and write a second, empty copy. The functions refuse it.
 *
 * Subject ids are opaque strings: whatever `referrer()` in `./config` and your
 * sign-up hook name, a user id or an organisation id. No name, address or
 * picture is stored.
 *
 * This file is YOURS to own and edit. `lunora registry add` splices a managed
 * `.extend(referral.extension)` into `lunora/schema.ts`, so the tables merge as
 * `referral_codes`, `referral_attributions` and `referral_commissions`.
 */
import { definePlugin, defineSchemaExtension, defineTable, v } from "@lunora/server";

/** The referral plugin. `lunora/schema.ts` wires it in with `.extend(referral.extension)`. */
export const referral = definePlugin("referral", {
    extension: defineSchemaExtension("referral", {
        tables: {
            /**
             * Who referred whom, one row per referred subject. A row keeps its `_id` for
             * good, so a later table (a commission ledger, say) can point at it.
             */
            attributions: defineTable({
                /** The code the referred subject arrived with. */
                code: v.string(),
                /** Written once, in the transaction that runs `onCompleted`, and never cleared. */
                completedAt: v.optional(v.number()),
                createdAt: v.number(),
                /** Empty once the referred subject was erased from a completed referral. */
                referredId: v.optional(v.string()),
                referrerId: v.string(),
                setAsideAt: v.optional(v.number()),
                /** For your own review. The referrer never sees it. */
                setAsideReason: v.optional(v.string()),
                status: v.union(v.literal("pending"), v.literal("completed"), v.literal("set_aside")),
                /** Step name → when it was first done. */
                steps: v.record(v.string(), v.number()),
            })
                // Unique: a subject is referred once. Rows without a `referredId` do not clash.
                .index("byReferred", ["referredId"], { unique: true })
                .index("byReferrer", ["referrerId"]),

            /** One code per referrer, with the counts of its referrals by status. */
            codes: defineTable({
                /** Set while the code is blocked: it records no new referral. */
                blockedAt: v.optional(v.number()),
                code: v.string(),
                completed: v.number(),
                createdAt: v.number(),
                /** Set while `erase` removes its referrals: it records and completes none. */
                erasingAt: v.optional(v.number()),
                pending: v.number(),
                referrerId: v.string(),
                setAside: v.number(),
            })
                .index("byCode", ["code"], { unique: true })
                .index("byReferrer", ["referrerId"], { unique: true }),

            /**
             * The commission ledger: one row per payment that earned, one per refund that took
             * some of it back. Empty unless `commission` is set in `./config`. It points at the
             * attribution but keeps its own `referrerId`, so it outlives both the attribution
             * and the account. No money moves here.
             */
            commissions: defineTable({
                /** Whole minor units (cents). Negative on a `reversed` row. */
                amountMinor: v.number(),
                /** When the payment or the refund was made. */
                at: v.number(),
                /** A plain string: `erase` may remove the row it names. */
                attributionId: v.string(),
                /** The referrer's balance in this currency after this row. */
                balanceMinor: v.number(),
                currency: v.string(),
                /** The payment's or the refund's own id, so a redelivered event books nothing twice. */
                eventKey: v.string(),
                kind: v.union(v.literal("earned"), v.literal("reversed")),
                /** `earned` only: what was paid, and how much of it was refunded so far. */
                paymentMinor: v.optional(v.number()),
                referrerId: v.string(),
                refundedMinor: v.optional(v.number()),
                /** `reversed` only: the `eventKey` of the payment it takes back from. */
                reverses: v.optional(v.string()),
                /** Counts up per referrer and currency: the highest one holds the balance, whatever the clock said. */
                seq: v.number(),
            })
                // Leads to the earliest payment that earned: where an earning period starts.
                .index("byAttribution", ["attributionId", "kind", "at"])
                // Per kind: some providers give a refund the id of its payment.
                .index("byEvent", ["kind", "eventKey"], { unique: true })
                .index("byReferrer", ["referrerId", "currency", "seq"], { unique: true }),
        },
    }),
});
