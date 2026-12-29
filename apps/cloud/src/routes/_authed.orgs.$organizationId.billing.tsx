import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { api } from "../../lunora/_generated/api";
import { BillingSection } from "../client/BillingSection";
import type { OrgId } from "../client/types";
import { sectionLoader } from "./-section-loader";

const BillingSectionRoute = (): ReactElement => {
    const { organizationId } = Route.useParams();
    const { preloaded } = Route.useLoaderData();

    return <BillingSection organizationId={organizationId as OrgId} preloaded={preloaded} />;
};

/** `billing` tab. Preloads the entitlement gate (see `-section-loader.ts`). */
export const Route = createFileRoute("/_authed/orgs/$organizationId/billing")({
    component: BillingSectionRoute,
    loader: sectionLoader(api.billing.entitlements),
});
