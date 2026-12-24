import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora insights` — a Convex-Insights-style report over the live worker's
 * per-function metrics. Surfaces write-conflict hot-spots (OCC contention, the
 * sharding signal), error hot-spots, and latency outliers. Metadata only; the
 * handler (lazy-loaded via `loader`) holds the logic.
 */
const insightsCommand: Command = {
    description: "Report write-conflict hot-spots, error rates, and latency outliers from a running Worker",
    examples: [
        ["lunora insights", "Report against the local dev worker"],
        ["lunora insights --shard channel:demo", "Scope the report to one shard"],
        ["lunora insights --format json", "Emit the raw report as JSON"],
        ["lunora insights --prod --url https://app.example.com --token $LUNORA_ADMIN_TOKEN", "Report against production"],
    ],
    group: "Develop",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "insights",
    options: [
        { description: "Explicit shard key (defaults to the root shard)", name: "shard", type: String },
        { description: "Max rows per section (default 10)", name: "limit", type: String },
        OUTPUT_FORMAT_OPTION,
        { description: "Target production: --url, else the production link from `lunora link` (unscoped or --env production)", name: "prod", type: Boolean },
        { description: "Accept the worker .lunora/project.json links as the --prod target (needed without --url)", name: "yes", type: Boolean },
        { description: "Worker URL (default http://localhost:8787)", name: "url", type: String },
        { description: "Admin bearer token (or LUNORA_ADMIN_TOKEN)", name: "token", type: String },
    ],
};

export { insightsCommand };

export type InsightsOptions = CreateOptions<{
    format: string | undefined;
    limit: string | undefined;
    prod: boolean | undefined;
    shard: string | undefined;
    token: string | undefined;
    url: string | undefined;
    yes: boolean | undefined;
}>;
