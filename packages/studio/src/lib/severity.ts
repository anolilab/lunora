import type { IssueSeverity } from "./admin";

/** Badge variant per severity: critical and high escalate visually, medium and low stay quiet. */
const severityVariant = (severity: IssueSeverity): "destructive" | "info" | "secondary" | "warning" => {
    if (severity === "critical") {
        return "destructive";
    }

    if (severity === "high") {
        return "warning";
    }

    return severity === "medium" ? "info" : "secondary";
};

// eslint-disable-next-line import/prefer-default-export -- named export by repo convention (no default exports)
export { severityVariant };
