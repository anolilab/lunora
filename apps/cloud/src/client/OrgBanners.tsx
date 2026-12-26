import type { ReturnOf } from "@lunora/client";
import type { ReactElement } from "react";

import type { api } from "../../lunora/_generated/api";

/**
 * The suspension/deletion fields off an organization row.
 *
 * Derived from the query's own return type rather than hand-declared. The previous
 * local shadow typed these as `number | undefined` and was reconciled with an
 * `org as OrgFlags` cast — which is exactly what hid a live bug: these columns come
 * from D1, which returns explicit `null` for an unset value, so the `=== undefined`
 * tests below were false for every organization and BOTH banners rendered on every
 * one. The cast asserted a shape the data never had, so the compiler could not say
 * so. Typing from the source keeps `null` visible.
 */
type OrgFlags = Pick<ReturnOf<typeof api.organizations.list>[number], "deletionRequestedAt" | "suspendedAt" | "suspendedReason">;

/**
 * Why an organization is suspended, keyed by `suspendedReason`. A lookup rather than
 * a ternary so a new reason is one entry, not a nested conditional.
 */
const SUSPENSION_DETAIL: Record<string, string> = {
    default: " — spend cap reached. Raise the cap or upgrade your plan to restore service.",
    dunning: " — payment failed. Update your billing details to restore service.",
    overage: " — prepaid credit used up. Contact Lunora support to add credit and restore service.",
    support: " — suspended by Lunora support. Contact support to restore service.",
};

/** Suspension / pending-deletion banners. */
export const OrgBanners = ({ org }: { org: OrgFlags }): ReactElement | null => {
    // `== null` on purpose: D1 hands back `null`, the validators describe the column
    // as optional, and both mean "not set". `=== undefined` caught only one of them.
    const suspended = org.suspendedAt != null;
    const deleting = org.deletionRequestedAt != null;

    if (!suspended && !deleting) {
        return null;
    }

    return (
        <>
            {suspended ? (
                <div className="callout error" role="alert">
                    This organization is suspended
                    {SUSPENSION_DETAIL[org.suspendedReason ?? ""] ?? SUSPENSION_DETAIL.default}
                </div>
            ) : null}
            {deleting ? (
                <div className="rounded-lg border bg-muted/30 p-4 text-sm" role="alert">
                    Deletion requested — this organization and all its data will be erased after the 30-day retention window.
                </div>
            ) : null}
        </>
    );
};
