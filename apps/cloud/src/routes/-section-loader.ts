import type { FunctionReference, Preloaded, ReturnOf } from "@lunora/client";

import type { OrgId } from "../client/types";
import { preload } from "../ssr/loader";

/** A query whose only argument is the organization — every dashboard tab's primary read. */
type OrgScopedQuery = FunctionReference<"query", { organizationId: OrgId }>;

/**
 * Loader for a dashboard tab: preload the section's primary query on the edge as the
 * signed-in user. {@link OrgScopedQuery} rejects a query that needs more than the org,
 * so those tabs keep bespoke loaders. The entitlement-gated tabs preload the gate, not
 * the table: the paid/unpaid decision is server-rendered with no upsell flash, and the
 * list arrives client-side. The `-` filename prefix keeps TanStack Router from routing it.
 */
export const sectionLoader =
    <F extends OrgScopedQuery>(reference: F) =>
    async ({ params }: { params: { organizationId: string } }): Promise<{ preloaded: Preloaded<ReturnOf<F>> }> => {
        return {
            // The `OrgScopedQuery` constraint fixes `ArgsOf<F>` to this exact shape;
            // TS will not narrow it through the type parameter, so assert once here
            // instead of at all 18 call sites.
            preloaded: await preload(reference, { organizationId: params.organizationId as OrgId } as Parameters<typeof preload<F>>[1]),
        };
    };
