import { describe, expect, it } from "vitest";

import { buildMcpUsage } from "../../../src/features/mcp-usage/mcp-usage";
import type { MetricHistoryPoint, MetricHistorySeries } from "../../../src/lib/admin";

const MINUTE = 60_000;
const NOW = 5 * MINUTE;

/** A histogram bucket as `@lunora/observability` folds it, from call times in seconds. */
const bucket = (bucketMs: number, seconds: number[]): MetricHistoryPoint => {
    return {
        bucketMs,
        count: seconds.length,
        last: seconds.at(-1) ?? 0,
        max: Math.max(...seconds),
        min: Math.min(...seconds),
        sum: seconds.reduce((total, value) => total + value, 0),
    };
};

const series = (attributes: Record<string, unknown>, points: MetricHistoryPoint[], name = "mcp.server.operation.duration"): MetricHistorySeries => {
    return { attributes: { "mcp.method.name": "tools/call", ...attributes }, functionPath: "usage:toolCalled", kind: "histogram", name, points };
};

describe(buildMcpUsage, () => {
    it("joins a tool's successful and failed calls into one row, in milliseconds", () => {
        expect.assertions(2);

        const usage = buildMcpUsage(
            {
                series: [
                    series({ "gen_ai.tool.name": "list" }, [bucket(0, [0.25, 0.5]), bucket(MINUTE, [0.25])]),
                    series({ "error.type": "_OTHER", "gen_ai.tool.name": "list" }, [bucket(0, [1])]),
                    series({ "gen_ai.tool.name": "start" }, [bucket(0, [2])]),
                ],
            },
            NOW,
        );

        expect(usage.tools).toStrictEqual([
            { calls: 4, errors: 1, slowestMs: 1000, tool: "list", totalMs: 2000 },
            { calls: 1, errors: 0, slowestMs: 2000, tool: "start", totalMs: 2000 },
        ]);
        expect(usage.totals).toStrictEqual({ calls: 5, errors: 1, slowestMs: 2000, totalMs: 4000 });
    });

    it("draws a silent minute as zero", () => {
        expect.assertions(1);

        const usage = buildMcpUsage({ series: [series({ "gen_ai.tool.name": "list" }, [bucket(0, [0.1, 0.1]), bucket(3 * MINUTE, [0.1])])] }, NOW);

        expect(usage.trend).toStrictEqual([2, 0, 0, 1]);
    });

    it("ignores other metrics and MCP requests that are no tool call", () => {
        expect.assertions(1);

        const usage = buildMcpUsage(
            {
                series: [
                    series({ "gen_ai.tool.name": "list" }, [bucket(0, [1])], "gen_ai.usage.cost"),
                    series({ "mcp.method.name": "initialize" }, [bucket(0, [1])]),
                ],
            },
            NOW,
        );

        expect(usage).toStrictEqual({ tools: [], totals: { calls: 0, errors: 0, slowestMs: 0, totalMs: 0 }, trend: [] });
    });

    it("leaves out what is older than 24 hours, which another series can still hold", () => {
        expect.assertions(1);

        const usage = buildMcpUsage(
            {
                series: [
                    series({ "error.type": "_OTHER", "gen_ai.tool.name": "list" }, [bucket(0, [1])]),
                    series({ "gen_ai.tool.name": "list" }, [bucket(48 * 60 * MINUTE, [0.5])]),
                ],
            },
            48 * 60 * MINUTE,
        );

        expect(usage.totals).toStrictEqual({ calls: 1, errors: 0, slowestMs: 500, totalMs: 500 });
    });

    it("is empty before the history has loaded", () => {
        expect.assertions(1);

        expect(buildMcpUsage(undefined, NOW).tools).toStrictEqual([]);
    });
});
