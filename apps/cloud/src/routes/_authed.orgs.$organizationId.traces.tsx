import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { api } from "../../lunora/_generated/api";
import { TracesSection } from "../client/TracesSection";
import type { OrgId } from "../client/types";
import { sectionLoader } from "./-section-loader";

const TracesSectionRoute = (): ReactElement => {
    const { organizationId } = Route.useParams();
    const { preloaded } = Route.useLoaderData();
    const { traceId } = Route.useSearch();

    // `key` remounts the section when `?traceId=` changes; see the logs route for why.
    return <TracesSection focusTraceId={traceId} key={traceId ?? ""} organizationId={organizationId as OrgId} preloaded={preloaded} />;
};

/** `traces` tab — see `-section-loader.ts` for how its data is server-rendered. */
export const Route = createFileRoute("/_authed/orgs/$organizationId/traces")({
    component: TracesSectionRoute,
    validateSearch: (search: Record<string, unknown>): { traceId?: string } => {
        return {
            traceId: typeof search.traceId === "string" ? search.traceId : undefined,
        };
    },
    loader: sectionLoader(api.projects.listByOrg),
});
