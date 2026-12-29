/**
 * Overage-reconciliation glue. Wires the pure
 * `reconcileAllOverages` fleet driver to the control-plane D1: gathers each
 * org's plan + period usage + already-debited watermark, and builds the fleet
 * ports (watermark advance, exhaustion suspend, recovery un-suspend). The Creem
 * credits ledger + the schedule live in `server.ts` (this stays store-only, so
 * the mapping and the suspend/recover writes are testable against a fake store).
 */
import { toSubscription } from "../../lunora/entitlements";
import type { ControlPlaneDatabase } from "../store";
import { drainTable } from "../store";
import { dunningGraceLapsed } from "./dunning";
import type { OverageFleetPorts, OverageOrgInput } from "./overage";
import { WatermarkClaimLostError } from "./overage";
import { plansByReference } from "./plan-of";
import type { PeriodUsage } from "./spend";
import { isBillableUsage } from "./usage";

/** A subscription row as `toSubscription` reads it, so the plan comes from the same resolution the quota check uses. */
type SubscriptionRow = Parameters<typeof toSubscription>[0];

interface OrgRow {
    _id: string;
    creditsAccountId?: string;
    paymentFailedAt?: null | number;
    suspendedReason?: null | string;
}

interface UsageRow {
    billable?: boolean | null;
    kind: string;
    organizationId: string;
    periodStart: number;
    quantity: number;
}

interface BoxRow {
    enrolledAt?: null | number;
    organizationId: string;
    revokedAt?: null | number;
}

/**
 * Boxes billed for the period starting `periodStart`, per org: every box
 * enrolled and not revoked before the period began. A box revoked during the
 * month still counts for it, so the count only grows within a period.
 */
export const billedBoxesByOrg = (boxes: ReadonlyArray<BoxRow>, periodStart: number): Map<string, number> => {
    const counts = new Map<string, number>();

    for (const box of boxes) {
        if (box.enrolledAt != null && (box.revokedAt == null || box.revokedAt >= periodStart)) {
            counts.set(box.organizationId, (counts.get(box.organizationId) ?? 0) + 1);
        }
    }

    return counts;
};

interface DebitRow {
    debitedCredits: number;
    organizationId: string;
    periodStart: number;
}

export interface OverageReconcileData {
    /** org id → its Creem credits-account id (null when none purchased yet). */
    accounts: Map<string, null | string>;
    inputs: OverageOrgInput[];
    /** org id → its stamped dunning `paymentFailedAt`, for orgs with one (the recovery hands off to dunning). */
    paymentFailedAt: Map<string, number>;
    /** org id → its current `suspendedReason` (for the recovery gate). */
    suspension: Map<string, string | undefined>;
}

/**
 * Read the fleet's reconciliation inputs for the period: per org, the plan,
 * the aggregated request/CPU usage, and the credits already debited (the
 * watermark). Also returns the account-id and suspension maps the ledger +
 * ports need.
 */
export const buildOverageReconcileData = async (database: ControlPlaneDatabase, periodStart: number): Promise<OverageReconcileData> => {
    // Drained, not single-paged. This is the money path: `findMany` answers one
    // 1000-row page, so the previous reads silently evaluated an arbitrary slice
    // of the fleet — orgs past the boundary were never debited, never suspended
    // when their credits ran out, never un-suspended when topped up, and the sweep
    // reported success either way. `platformUsage` crosses 1000 rows quickly,
    // because `rollup` only compacts CLOSED periods, so the truncation bit the
    // current period first. The identical bug was already fixed in
    // `lunora/usage.ts`'s spend-cap sweep; `src/` just had no way to express it.
    // The plan a period is billed on comes from the synced subscriptions, not the
    // column the caller set at creation (`src/billing/plan-of.ts`).
    const [organizations, subscriptions] = await Promise.all([
        drainTable<OrgRow>(database, "organizations"),
        drainTable<SubscriptionRow>(database, "payment_subscriptions"),
    ]);
    const plans = plansByReference(subscriptions.map((row) => toSubscription(row)));

    // The period filter belongs in the QUERY — filtering it in JS after a bounded
    // read is the second half of the same bug, since rows from other periods
    // consumed the budget that this period's rows needed.
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await -- both drains run against the SAME D1 connection, so overlapping them adds contention rather than parallelism.
    const usageRows = await drainTable<UsageRow>(database, "platformUsage", { where: { periodStart } });
    const usageByOrg = new Map<string, PeriodUsage>();

    // Only the customer-priced meters are folded in: `overageCreditsOwed` bills
    // requests + CPU, so summing storage or DO duration here would put usage in
    // the bucket that no rate ever converts into credits. The *cap* prices the
    // whole bill (`src/billing/spend.ts`) — that asymmetry is deliberate.
    for (const row of usageRows) {
        // Box-reported counts are never billed (plan 458 D12).
        if ((row.kind !== "requests" && row.kind !== "cpuMs") || !isBillableUsage(row)) {
            continue;
        }

        const bucket = usageByOrg.get(row.organizationId) ?? { cpuMs: 0, requests: 0 };

        bucket[row.kind] = (bucket[row.kind] ?? 0) + row.quantity;
        usageByOrg.set(row.organizationId, bucket);
    }

    const debitRows = await drainTable<DebitRow>(database, "overageDebits", { where: { periodStart } });
    const boxesByOrg = billedBoxesByOrg(await drainTable<BoxRow>(database, "boxes"), periodStart);
    const debitedByOrg = new Map<string, number>();

    for (const row of debitRows) {
        if (row.periodStart === periodStart) {
            debitedByOrg.set(row.organizationId, row.debitedCredits);
        }
    }

    const accounts = new Map<string, null | string>();
    const suspension = new Map<string, string | undefined>();
    const paymentFailedAt = new Map<string, number>();
    const inputs: OverageOrgInput[] = [];

    for (const organization of organizations) {
        accounts.set(organization._id, organization.creditsAccountId ?? null);
        // Recovery writes `suspendedReason: null`, so a lifted org reads back null,
        // not absent — keeping null would make `onExhausted` treat it as suspended forever.
        suspension.set(organization._id, organization.suspendedReason ?? undefined);

        if (organization.paymentFailedAt != null) {
            paymentFailedAt.set(organization._id, organization.paymentFailedAt);
        }

        inputs.push({
            alreadyDebitedCredits: debitedByOrg.get(organization._id) ?? 0,
            boxes: boxesByOrg.get(organization._id) ?? 0,
            organizationId: organization._id,
            periodStart,
            plan: plans.get(organization._id) ?? "free",
            usage: usageByOrg.get(organization._id) ?? { cpuMs: 0, requests: 0 },
        });
    }

    return { accounts, inputs, paymentFailedAt, suspension };
};

/**
 * The fleet ports over the control-plane store: advance the `overageDebits`
 * watermark (forward-only), suspend an exhausted org (`suspendedReason:
 * "overage"`, audited), and lift only *overage* suspensions on recovery. `now`
 * timestamps the writes; `suspension` gates the recovery so a spend-cap/dunning
 * suspension is never lifted here.
 */
export const overageFleetPorts = (
    database: ControlPlaneDatabase,
    ledger: OverageFleetPorts["ledger"],
    now: number,
    suspension: Map<string, string | undefined>,
    paymentFailedAt: ReadonlyMap<string, number>,
): OverageFleetPorts => {
    return {
        advanceWatermark: async (organizationId, periodStart, debitedCredits) => {
            const { page } = await database.findMany("overageDebits", { where: { organizationId, periodStart } });
            const existing = (page as DebitRow[])[0] as (DebitRow & { _id: string }) | undefined;

            if (!existing) {
                try {
                    await database.insert("overageDebits", { debitedCredits, organizationId, periodStart, updatedAt: now });

                    return;
                } catch (error) {
                    const retry = await database.findMany("overageDebits", { where: { organizationId, periodStart } });

                    if (retry.page.length > 0) {
                        throw new WatermarkClaimLostError();
                    }

                    throw error;
                }
            }

            if (debitedCredits <= existing.debitedCredits) {
                throw new WatermarkClaimLostError();
            }

            if (database.patchIf === undefined) {
                throw new Error("overage watermark requires a compare-and-set capable control-plane store");
            }

            const { applied } = await database.patchIf("overageDebits", existing._id, {
                patch: { debitedCredits, updatedAt: now },
                where: { debitedCredits: existing.debitedCredits },
            });

            if (!applied) {
                throw new WatermarkClaimLostError();
            }
        },
        ledger,
        onExhausted: async (organizationId) => {
            if (suspension.get(organizationId) !== undefined) {
                return; // already suspended (by any mechanism) — don't override the reason
            }

            await database.patch("organizations", organizationId, { suspendedAt: now, suspendedReason: "overage" });
            await database.insert("auditLog", {
                action: "organization.suspend",
                actorUserId: "system:overage",
                createdAt: now,
                organizationId,
                target: "prepaid credit balance exhausted",
            });
        },
        onRecovered: async (organizationId) => {
            // Only lift our own suspensions — dunning/spend-cap/support ones stay.
            if (suspension.get(organizationId) !== "overage") {
                return;
            }

            if (dunningGraceLapsed(paymentFailedAt.get(organizationId), now)) {
                await database.patch("organizations", organizationId, { suspendedReason: "dunning" });
                await database.insert("auditLog", {
                    action: "organization.suspend",
                    actorUserId: "system:dunning",
                    createdAt: now,
                    organizationId,
                    target: "prepaid credit balance restored; payment failure grace exhausted",
                });

                return;
            }

            await database.patch("organizations", organizationId, { suspendedAt: null, suspendedReason: null });
            await database.insert("auditLog", {
                action: "organization.unsuspend",
                actorUserId: "system:overage",
                createdAt: now,
                organizationId,
                target: "prepaid credit balance restored",
            });
        },
    };
};
