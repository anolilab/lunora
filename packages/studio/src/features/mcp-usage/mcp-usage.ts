/**
 * Fold `mcp.server.operation.duration` into calls, errors and time per tool.
 *
 * `recordToolCall` from `@lunora/mcp` records one histogram sample per finished tool call, in
 * seconds. In the per-minute metric history a bucket's `count` is therefore the number of calls,
 * its `sum` their total time and its `max` the slowest one. A failed call is a series of its own,
 * told apart by `error.type`.
 */
import type { MetricHistoryResult } from "../../lib/admin";

const TOOL_CALL_METRIC = "mcp.server.operation.duration";
const TOOL_ATTRIBUTE = "gen_ai.tool.name";
const ERROR_ATTRIBUTE = "error.type";

/** Width of one metric-history bucket. */
const BUCKET_MS = 60_000;

/** What the page covers. The history drops a series' old buckets only when that series records again, so older ones can still be there. */
const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Calls, failures and time of one tool, or of all of them. */
interface ToolTotals {
    calls: number;
    errors: number;
    slowestMs: number;
    totalMs: number;
}

interface ToolRow extends ToolTotals {
    tool: string;
}

interface McpUsage {
    /** One row per tool, most called first. */
    tools: ToolRow[];
    totals: ToolTotals;
    /** Calls per minute, oldest first. A silent minute is a zero, not a gap. */
    trend: number[];
}

const emptyTotals = (): ToolTotals => {
    return { calls: 0, errors: 0, slowestMs: 0, totalMs: 0 };
};

const addTotals = (a: ToolTotals, b: ToolTotals): ToolTotals => {
    return { calls: a.calls + b.calls, errors: a.errors + b.errors, slowestMs: Math.max(a.slowestMs, b.slowestMs), totalMs: a.totalMs + b.totalMs };
};

const buildTrend = (callsPerBucket: ReadonlyMap<number, number>): number[] => {
    if (callsPerBucket.size === 0) {
        return [];
    }

    const buckets = [...callsPerBucket.keys()].toSorted((a, b) => a - b);
    const last = buckets.at(-1) ?? 0;
    const start = buckets[0] ?? 0;
    const trend: number[] = [];

    for (let bucketMs = start; bucketMs <= last; bucketMs += BUCKET_MS) {
        trend.push(callsPerBucket.get(bucketMs) ?? 0);
    }

    return trend;
};

const buildMcpUsage = (history: MetricHistoryResult | undefined, now: number): McpUsage => {
    const rows = new Map<string, ToolRow>();
    const callsPerBucket = new Map<number, number>();
    let totals = emptyTotals();

    for (const { attributes, name, points } of history?.series ?? []) {
        const tool = attributes?.[TOOL_ATTRIBUTE];

        // The convention's metric covers every MCP request; only a tool call names a tool.
        if (name !== TOOL_CALL_METRIC || typeof tool !== "string") {
            continue;
        }

        const failed = attributes?.[ERROR_ATTRIBUTE] !== undefined;

        for (const { bucketMs, count, max, sum } of points) {
            if (bucketMs <= now - WINDOW_MS) {
                continue;
            }

            const bucket: ToolTotals = { calls: count, errors: failed ? count : 0, slowestMs: max * 1000, totalMs: sum * 1000 };

            rows.set(tool, { tool, ...addTotals(rows.get(tool) ?? emptyTotals(), bucket) });
            totals = addTotals(totals, bucket);
            callsPerBucket.set(bucketMs, (callsPerBucket.get(bucketMs) ?? 0) + count);
        }
    }

    return {
        tools: [...rows.values()].toSorted((a, b) => b.calls - a.calls || a.tool.localeCompare(b.tool)),
        totals,
        trend: buildTrend(callsPerBucket),
    };
};

export type { McpUsage, ToolRow, ToolTotals };
export { buildMcpUsage, TOOL_CALL_METRIC };
