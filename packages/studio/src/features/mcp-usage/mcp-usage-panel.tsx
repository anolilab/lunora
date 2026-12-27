import type { ReactElement } from "react";

import ErrorAlert from "../../components/error-alert";
import { LiveError } from "../../components/live-status";
import { ShardInput } from "../../components/shard-input";
import StatCard from "../../components/stat-card";
import { Card, CardHeader, CardTitle } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { useAdminQuery } from "../../hooks/use-admin-query";
import { useShardKey } from "../../hooks/use-shard-key";
import { useT } from "../../i18n/i18n-context";
import type { MetricHistoryResult } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { formatLatency, formatTokens } from "../reports/metrics-format";
import { Sparkline } from "../reports/sparkline";
import type { ToolTotals } from "./mcp-usage";
import { buildMcpUsage, TOOL_CALL_METRIC } from "./mcp-usage";

const averageMs = ({ calls, totalMs }: ToolTotals): number => (calls === 0 ? 0 : totalMs / calls);

const errorRate = ({ calls, errors }: ToolTotals): string => (calls === 0 ? "—" : `${((errors / calls) * 100).toFixed(1)}%`);

interface McpUsagePanelProps {
    readonly initialShardKey?: string;
}

/**
 * The MCP usage page: which tools assistants call on this app's own MCP server, how often they
 * fail and how long they take. Everything comes from the shard's metric history, so the page is
 * empty until the app records its tool calls and keeps that history.
 */
const McpUsagePanel = ({ initialShardKey }: McpUsagePanelProps): ReactElement => {
    const t = useT();
    const { queryShardKey, setShardKey, shardKey } = useShardKey(initialShardKey);
    const { data, error, liveError } = useAdminQuery<MetricHistoryResult>(
        ADMIN_FUNCTIONS.getMetricHistory,
        { name: TOOL_CALL_METRIC },
        { live: true, shardKey: queryShardKey },
    );
    // react-doctor-disable-next-line react-hooks-js/purity -- the 24 hour window ends now, so it has to read the wall clock and is meant to move on every render
    const { tools, totals, trend } = buildMcpUsage(data, Date.now());

    return (
        <section className="flex flex-col gap-4" data-testid="mcp-usage-panel">
            <ShardInput onChange={setShardKey} testId="mcp-usage-shard-input" value={shardKey} />

            {error === null ? null : <ErrorAlert error={error} shardKey={queryShardKey} testId="mcp-usage-error" />}
            <LiveError message={liveError} prefix="mcp-usage" />

            {data !== undefined && tools.length === 0 && (
                <EmptyState
                    description={t("Pass onToolCall to your MCP server, record each call with recordToolCall, and turn on metricHistory.")}
                    testId="mcp-usage-empty"
                    title={t("No tool calls recorded")}
                />
            )}

            {tools.length > 0 && (
                <>
                    <p className="text-xs text-muted-foreground" data-testid="mcp-usage-window">
                        {data?.truncated === true
                            ? t("There are more entries than this page reads, so the oldest hours are missing from the totals.")
                            : t("Totals cover the retained metric history (up to the last 24 hours).")}
                    </p>

                    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard
                            chart={
                                trend.length >= 2 ? (
                                    <Sparkline ariaLabel={t("Calls per minute")} className="h-7 w-24" series={trend} testId="mcp-usage-trend" />
                                ) : undefined
                            }
                            label={t("Calls")}
                            testId="mcp-usage-calls"
                            value={formatTokens(totals.calls)}
                        />
                        <StatCard label={t("Error rate")} testId="mcp-usage-error-rate" value={errorRate(totals)} />
                        <StatCard label={t("Avg")} testId="mcp-usage-average" value={formatLatency(averageMs(totals))} />
                        <StatCard label={t("Slowest")} testId="mcp-usage-slowest" value={formatLatency(totals.slowestMs)} />
                    </dl>

                    <Card className="gap-0 py-0">
                        <CardHeader className="px-4 py-3">
                            <CardTitle>{t("By tool")}</CardTitle>
                        </CardHeader>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>{t("Tool")}</TableHead>
                                    <TableHead className="text-end">{t("Calls")}</TableHead>
                                    <TableHead className="text-end">{t("Errors")}</TableHead>
                                    <TableHead className="text-end">{t("Avg")}</TableHead>
                                    <TableHead className="text-end">{t("Slowest")}</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {tools.map((row) => (
                                    <TableRow data-testid="mcp-usage-tool" key={row.tool}>
                                        <TableCell className="max-w-[280px] truncate font-mono" title={row.tool}>
                                            {row.tool}
                                        </TableCell>
                                        <TableCell className="text-end tabular-nums">{formatTokens(row.calls)}</TableCell>
                                        <TableCell className="text-end tabular-nums">{formatTokens(row.errors)}</TableCell>
                                        <TableCell className="text-end tabular-nums">{formatLatency(averageMs(row))}</TableCell>
                                        <TableCell className="text-end tabular-nums">{formatLatency(row.slowestMs)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                </>
            )}
        </section>
    );
};

export default McpUsagePanel;
