import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { api } from "../../lunora/_generated/api";
import { AlertsSection } from "../client/AlertsSection";
import type { OrgId } from "../client/types";
import { sectionLoader } from "./-section-loader";

const AlertsSectionRoute = (): ReactElement => {
    const { organizationId } = Route.useParams();
    const { preloaded } = Route.useLoaderData();

    return <AlertsSection organizationId={organizationId as OrgId} preloaded={preloaded} />;
};

/** `alerts` tab. Preloads the entitlement gate (see `-section-loader.ts`). */
export const Route = createFileRoute("/_authed/orgs/$organizationId/alerts")({
    component: AlertsSectionRoute,
    loader: sectionLoader(api.billing.entitlements),
});
