/**
 * Overage billing on Creem prepaid credits. Creem has
 * no metered subscription pricing (products are `recurring`/`onetime` only),
 * but it ships a first-party credits ledger (per-customer accounts, idempotent
 * credit/debit by `reference`). So overage is **prepaid**: orgs buy credit
 * packs (one-time Creem products; the purchase webhook credits the account),
 * and the platform debits credits for usage beyond the plan's included quota.
 *
 * Prepaid is a feature, not a workaround: there is no surprise invoice — an
 * exhausted balance degrades service (the existing suspension machinery)
 * instead of growing a bill, which is the C1 bill-shock posture, and a credit
 * pack purchase is a normal taxed MoR sale so the tax story stays Creem's.
 *
 * Credits are denominated in **minor units (cents)**: 1 credit = $0.01 of
 * usage at the overage rate. This module is the pure planner; the Creem
 * debit call is the injected 🌐 port.
 */

import type { PeriodUsage } from "./spend";

/**
 * Usage included in each plan per period before overage debits start.
 *
 * Deliberately narrower than the cost model's meter set: the *cap*
 * (`src/billing/spend.ts`) prices the whole Cloudflare bill because its job is
 * blast-radius control, whereas what a customer is *charged* for is a pricing
 * decision. Today customers are charged on requests + CPU only, so an org can
 * be capped for spend (storage, DO duration) it was never invoiced for — which
 * is the intended asymmetry for a prepaid model, not an oversight.
 */
export const INCLUDED_USAGE: Record<string, PeriodUsage> = {
    enterprise: { cpuMs: 3_000_000_000, requests: 1_000_000_000 },
    free: { cpuMs: 3_000_000, requests: 1_000_000 },
    pro: { cpuMs: 30_000_000, requests: 10_000_000 },
};

/**
 * The monthly charge for one customer box (plan 458 D12, G16): $5.00, in
 * credits. A box's compute is the customer's own; this prices what the
 * platform runs for it — its session object, its DNS, its releases and
 * upgrades. Charged for every box enrolled and not revoked before the period
 * began, whole months (a box revoked mid-month is still that month's), so the
 * amount owed only ever grows within a period, as the delta debit requires.
 */
export const BOX_CREDITS_PER_MONTH = 500;

/** Overage rates in credits (cents) per million units — cost-plus over the WfP basis. */
const REQUEST_CREDITS_PER_MILLION = 100; // $1.00 per 1M requests (~3.3x cost)
const CPU_MS_CREDITS_PER_MILLION = 10; // $0.10 per 1M CPU-ms (~5x cost)

/** Included usage for a plan; unknown plans get the free allowance (never unlimited). */
export const includedUsageFor = (plan: string): PeriodUsage => INCLUDED_USAGE[plan] ?? INCLUDED_USAGE["free"] ?? { cpuMs: 0, requests: 0 };

/**
 * Cumulative overage credits owed for the period so far: usage beyond the
 * plan's included quota, priced at the overage rates, floored at whole
 * credits, plus {@link BOX_CREDITS_PER_MONTH} for each box billed this period.
 * Monotonically non-decreasing within a period, which makes the delta-debit
 * below safe to re-run.
 */
export const overageCreditsOwed = (plan: string, usage: PeriodUsage, boxes = 0): number => {
    const included = includedUsageFor(plan);
    const overRequests = Math.max(0, (usage.requests ?? 0) - (included.requests ?? 0));
    const overCpuMs = Math.max(0, (usage.cpuMs ?? 0) - (included.cpuMs ?? 0));

    return Math.floor((overRequests * REQUEST_CREDITS_PER_MILLION + overCpuMs * CPU_MS_CREDITS_PER_MILLION) / 1_000_000) + boxes * BOX_CREDITS_PER_MONTH;
};

export interface OverageDebitPlan {
    /** Credits to debit now (owed minus already debited; never negative). */
    debitCredits: number;
    /** Cumulative credits owed for the period after this debit. */
    owedCredits: number;

    /**
     * Idempotent Creem `reference` for this debit: encodes org, period, and
     * the cumulative watermark, so a crashed-and-retried run re-sends the SAME
     * reference for the same delta and Creem dedupes it.
     */
    reference: string;
}

/**
 * Plan the next debit for an org: the delta between cumulative credits owed
 * and what previous runs already debited. Returns null when nothing is owed.
 */
export const planOverageDebit = (input: {
    alreadyDebitedCredits: number;
    /** Boxes billed this period (plan 458 G16). */
    boxes?: number;
    organizationId: string;
    periodStart: number;
    plan: string;
    usage: PeriodUsage;
}): null | OverageDebitPlan => {
    const owedCredits = overageCreditsOwed(input.plan, input.usage, input.boxes ?? 0);
    const debitCredits = owedCredits - input.alreadyDebitedCredits;

    if (debitCredits <= 0) {
        return null;
    }

    return {
        debitCredits,
        owedCredits,
        reference: `overage:${input.organizationId}:${String(input.periodStart)}:${String(owedCredits)}`,
    };
};

/** The Creem credits ledger surface the reconciliation cron needs (🌐 port). */
export interface CreditsLedgerPort {
    /** Current balance in credits, or null when the org has no credits account. */
    balance: (organizationId: string) => Promise<null | number>;
    /** Idempotent debit (Creem dedupes by `reference`). */
    debit: (organizationId: string, credits: number, reference: string) => Promise<void>;
}

export type OverageOutcome = { credits: number; status: "debited" } | { status: "exhausted" } | { status: "none" };

/** The watermark advance lost a race (or already held a later value); no debit may follow. */
export class WatermarkClaimLostError extends Error {
    public constructor() {
        super("overage watermark was advanced by another writer");
        this.name = "WatermarkClaimLostError";
    }
}

/**
 * Reconcile one org's overage against its prepaid balance. Debits the owed
 * delta when the balance covers it; reports `exhausted` when it doesn't (the
 * caller suspends via the existing C1 machinery — no negative balances, no
 * surprise bills). A missing credits account with owed overage is `exhausted`.
 *
 * `commitWatermark` (the platform-side "already debited" record) is persisted
 * **before** the Creem debit, on purpose: the debit + the watermark can't be
 * one transaction (Creem is external), so the failure direction is chosen to
 * under-bill, never double-bill. If the watermark write fails, no debit happens
 * and the next run retries cleanly with the same `owed` → same idempotency
 * `reference`. If the debit fails after the watermark advanced, that delta is
 * simply not charged (revenue loss, never a double charge) — without this
 * ordering a swallowed watermark failure plus later usage growth would change
 * `reference` and defeat Creem's dedup, charging the customer twice.
 */
export const reconcileOverage = async (
    input: { alreadyDebitedCredits: number; boxes?: number; organizationId: string; periodStart: number; plan: string; usage: PeriodUsage },
    ledger: CreditsLedgerPort,
    commitWatermark?: (owedCredits: number) => Promise<void>,
): Promise<OverageOutcome> => {
    const plan = planOverageDebit(input);

    if (!plan) {
        return { status: "none" };
    }

    const balance = await ledger.balance(input.organizationId);

    if (balance === null || balance < plan.debitCredits) {
        return { status: "exhausted" };
    }

    try {
        await commitWatermark?.(plan.owedCredits);
    } catch (error) {
        if (error instanceof WatermarkClaimLostError) {
            return { status: "none" };
        }

        throw error;
    }

    await ledger.debit(input.organizationId, plan.debitCredits, plan.reference);

    return { credits: plan.debitCredits, status: "debited" };
};

export interface OverageOrgInput {
    alreadyDebitedCredits: number;
    /** Boxes billed this period: enrolled, and not revoked before it began (plan 458 G16). */
    boxes?: number;
    organizationId: string;
    periodStart: number;
    plan: string;
    usage: PeriodUsage;
}

export interface OverageFleetPorts {
    /** Advance the platform-side watermark, before the debit is attempted (forward-only upstream). */
    advanceWatermark: (organizationId: string, periodStart: number, debitedCredits: number) => Promise<void>;
    ledger: CreditsLedgerPort;
    /** Balance can't cover the owed delta — suspend via the C1 machinery. */
    onExhausted: (organizationId: string) => Promise<void>;

    /**
     * The org's overage is covered this run (debited or nothing owed) — lift any
     * overage suspension. Self-healing: an org that topped up its balance is
     * un-suspended on the next reconcile. Optional (a fleet without a suspension
     * model omits it). Only lifts *overage* suspensions (the wiring checks).
     */
    onRecovered?: (organizationId: string) => Promise<void>;
}

export interface OverageFleetSummary {
    debitedCredits: number;
    debitedOrgs: number;
    exhausted: number;
}

/**
 * Reconcile every org's overage for the period. Per-org failures are isolated
 * (one org's Creem error never blocks the fleet), the watermark advances before
 * the debit (so a failed debit under-bills rather than double-bills), and
 * exhausted orgs go to the suspension hook.
 */
export const reconcileAllOverages = async (organizations: ReadonlyArray<OverageOrgInput>, ports: OverageFleetPorts): Promise<OverageFleetSummary> => {
    const summary: OverageFleetSummary = { debitedCredits: 0, debitedOrgs: 0, exhausted: 0 };

    for (const organization of organizations) {
        try {
            // The watermark is advanced *inside* reconcileOverage, before the
            // debit, so a partial failure under-bills rather than double-bills.
            // eslint-disable-next-line no-await-in-loop -- sequential: each org's debit is one paced provider call
            const outcome = await reconcileOverage(organization, ports.ledger, (owedCredits) =>
                ports.advanceWatermark(organization.organizationId, organization.periodStart, owedCredits),
            );

            if (outcome.status === "debited") {
                summary.debitedCredits += outcome.credits;
                summary.debitedOrgs += 1;
                // eslint-disable-next-line no-await-in-loop -- recovery follows its own org's debit
                await ports.onRecovered?.(organization.organizationId);
            } else if (outcome.status === "exhausted") {
                // eslint-disable-next-line no-await-in-loop -- suspension follows its own org's outcome
                await ports.onExhausted(organization.organizationId);
                summary.exhausted += 1;
            } else {
                // status "none" — nothing owed; the org is in good standing, so
                // lift any overage suspension left from a prior exhausted period.
                // eslint-disable-next-line no-await-in-loop -- recovery follows its own org's outcome
                await ports.onRecovered?.(organization.organizationId);
            }
        } catch {
            // Isolated: one org's failure never blocks the fleet. A failed watermark
            // write is retried next run with the same reference; a debit that fails
            // after the watermark advanced is not retried — that delta goes unbilled,
            // which is the chosen direction (never a double charge).
        }
    }

    return summary;
};
