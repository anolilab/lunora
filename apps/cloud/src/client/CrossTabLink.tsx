import { Link, useParams } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";

interface CrossTabLinkProps {
    children: ReactNode;
    /** The tab to open. */
    target: "logs" | "traces";
    /** The trace to focus in the target tab (omit to just switch tabs). */
    traceId?: string;
    /** `inline` sits within a text line (e.g. a log line); `standalone` stands on its own. */
    variant?: "inline" | "standalone";
}

/** The shared cross-tab deep link: the target tab is a route, the focused trace its `?traceId=` search param. */
export const CrossTabLink = ({ children, target, traceId, variant = "standalone" }: CrossTabLinkProps): ReactElement => {
    const { organizationId } = useParams({ from: "/_authed/orgs/$organizationId" });

    return (
        <Link
            className={variant === "inline" ? "cross-tab-link cross-tab-link-inline" : "cross-tab-link"}
            params={{ organizationId }}
            search={traceId === undefined ? {} : { traceId }}
            to={target === "logs" ? "/orgs/$organizationId/logs" : "/orgs/$organizationId/traces"}
        >
            {children}
        </Link>
    );
};
