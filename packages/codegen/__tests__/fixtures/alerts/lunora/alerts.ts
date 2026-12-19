// Alert rules for the shard: the golden pins the generated hooks, the tests pin the advisor lint.
import { defineAlerts } from "@lunora/observability";

export default defineAlerts({
    channels: { ops: { kind: "chat" } },
    rules: [
        { kind: "issue", name: "new-errors", severity: "high" },
        { kind: "errorRate", name: "error-spike", severity: "critical", threshold: 0.1, windowMs: 300_000 },
        { channels: ["ops"], kind: "latencyP95", name: "slow-list", path: "posts:list", severity: "medium", thresholdMs: 800, windowMs: 300_000 },
    ],
});
