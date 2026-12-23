/**
 * Your referral programme — added by `lunora registry add referral`.
 *
 * This file is YOURS, and the one to edit: who refers, which steps make a
 * referral count, and what a completed one earns. Re-adding the item never
 * overwrites it.
 */
import type { MutationCtx, QueryCtx } from "#lunora/_generated/server.js";

/** A referral that has just been completed. */
export interface CompletedReferral {
    /** The `_id` of its `referral_attributions` row: stable, so use it as the key of what you grant. */
    attributionId: string;
    completedAt: number;
    /** The new user or organisation. */
    referredId: string;
    /** The user or organisation whose code it arrived with. */
    referrerId: string;
}

export interface ReferralConfig {
    /**
     * Opt-in: a label for the person or organisation behind a referral, shown to the
     * referrer by `listMine`. Unset, the referrer sees dates and progress only. Read
     * "Data protection" in the item's README before you set it. It runs once per listed row.
     */
    describeReferred?: (ctx: QueryCtx, referredId: string) => Promise<string | undefined>;

    /** How often a public function may be called per minute. */
    limits: {
        /** Lookups of a code, per IP address. */
        checkCode: number;
        /** Requests for the own code, per signed-in user. */
        createCode: number;
    };

    /**
     * Runs once per completed referral, inside the transaction that completes it. If it
     * throws, the referral stays pending and the next attempt runs it again.
     *
     * Write to your own tables through `ctx.runMutation(internal.<module>.<fn>, …)`: `ctx.db`
     * here carries this item's row-level policies only. Hand anything that leaves the
     * database (an e-mail, a payment provider) to `ctx.scheduler.runAfter(0, …)`, which is
     * sent after the commit and dropped on a rollback.
     */
    onCompleted?: (ctx: MutationCtx, referral: CompletedReferral) => Promise<void>;

    /**
     * The subject the signed-in caller refers as, or `undefined` when they may not refer.
     * Derive it from the verified identity only. Row-level policies call it too, so it is
     * synchronous.
     *
     * For organisations, with the `saas` item's claims:
     *
     *     referrer: ({ identity }) =>
     *         typeof identity?.["activeOrganizationId"] === "string" ? identity["activeOrganizationId"] : undefined,
     */
    referrer: (caller: { identity: Record<string, unknown> | null; userId: string }) => string | undefined;

    /**
     * The steps after which a referral counts, for example `["email_verified", "first_purchase"]`.
     * The recorded sign-up is always the first one and is not listed. Empty: the sign-up
     * alone completes the referral.
     */
    steps: ReadonlyArray<string>;
}

export const referralConfig: ReferralConfig = {
    limits: { checkCode: 20, createCode: 10 },
    referrer: ({ userId }) => userId,
    steps: [],
};
