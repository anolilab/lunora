import type { SchedulerStatus } from "@lunora/client";
import type { ReactElement, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import ConnectionBadge from "../../components/connection-badge";
import { LiveError } from "../../components/live-status";
import { Badge } from "../../components/ui/badge";
import { Card } from "../../components/ui/card";
import { useAdminQuery } from "../../hooks/use-admin-query";
import useStudioClient from "../../hooks/use-studio-client";
import type { TFunction } from "../../i18n/i18n-context";
import { useT } from "../../i18n/i18n-context";
import type { AuthMetrics, FunctionCallStat, LogEntry, LogsResult, MetricsSnapshot, MigrationStatusRow } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, callOptions, errorCode, errorMessage, fireAndForget } from "../../lib/internal";
import { loadRecentShards, useShardScope } from "../../lib/shard-history";
import { cn } from "../../lib/utils";
import HealthDigest from "./health-digest";
import { shardsToAggregate } from "./metrics-aggregate";
import type { ShardSloResult, SloTotals } from "./slo-aggregate";
import { dedupeMigrations, mergeFunctionStats, sumShardMetrics } from "./slo-aggregate";
import type { SloLevel } from "./slo-format";
import { rateLevel, ratePercent, REQUEST_ERROR_CRIT, REQUEST_ERROR_WARN } from "./slo-format";
import { Sparkline } from "./sparkline";

interface HealthPanelProps {
    /** Shard key the metric/log reads target on first load. Defaults to the root shard. */
    readonly initialShardKey?: string;
}

const GET_AUTH_METRICS = adminRef(ADMIN_FUNCTIONS.getAuthMetrics);
const GET_FUNCTION_STATS = adminRef(ADMIN_FUNCTIONS.getFunctionStats);
const GET_LOGS = adminRef(ADMIN_FUNCTIONS.getLogs);
const GET_METRICS = adminRef(ADMIN_FUNCTIONS.getMetrics);
const MIGRATION_STATUS = adminRef(ADMIN_FUNCTIONS.migrationStatus);

/** Most recent error-level rows to show in the digest. */
const RECENT_ERROR_LIMIT = 5;

/** Minimum gap between live-driven cross-shard fan-outs, so a write burst can't hammer the worker. */
const MIN_FANOUT_INTERVAL_MS = 2000;

/** Functions shown in the "by error rate" list, worst first. */
const TOP_FUNCTION_LIMIT = 5;
// Auth failures tolerate a higher floor — users mistype passwords — so the bands are wider.
const AUTH_FAIL_WARN = 0.1;
const AUTH_FAIL_CRIT = 0.3;
// Scheduler backlog is an absolute job count, not a rate.
const BACKLOG_WARN = 1;
const BACKLOG_CRIT = 50;

/** The code a worker built without a `schedulerDO` namespace answers: there is no backlog, which is not a failed read. */
const SCHEDULER_NOT_CONFIGURED = "SCHEDULER_NOT_CONFIGURED";

/** An SLO's level, or `unknown` while a signal behind it is unread, which must never pass for healthy. */
type HealthLevel = SloLevel | "unknown";

/** Classify an absolute count (e.g. backlog) against warn/crit thresholds. `0` is always healthy. */
const countLevel = (count: number, warn: number, crit: number): SloLevel => {
    if (count >= crit) {
        return "crit";
    }

    return count >= warn ? "warn" : "ok";
};

/**
 * Sum the per-function metric buckets into app-level request / error series,
 * ordered oldest-first, for the durable trend sparklines. Buckets arrive
 * per-`(path, bucketMs)`; collapsing on `bucketMs` gives the whole app's
 * requests-per-minute and errors-per-minute — the lunora-attributed view CF's
 * per-Worker charts can't produce.
 */
const requestErrorSeries = (history: MetricsSnapshot["history"]): { errors: number[]; requests: number[] } => {
    const byBucket = new Map<number, { calls: number; errors: number }>();

    for (const bucket of history ?? []) {
        const slot = byBucket.get(bucket.bucketMs) ?? { calls: 0, errors: 0 };

        slot.calls += bucket.calls;
        slot.errors += bucket.errors;
        byBucket.set(bucket.bucketMs, slot);
    }

    const ordered = [...byBucket.entries()].toSorted((a, b) => a[0] - b[0]);

    return {
        errors: ordered.map(([, slot]) => slot.errors),
        requests: ordered.map(([, slot]) => slot.calls),
    };
};

/** Roll up migration rows into a one-line status + an SLO level (any failed → crit, any running → warn). */
const migrationSummary = (rows: MigrationStatusRow[]): { failed: number; level: SloLevel; running: number } => {
    let failed = 0;
    let running = 0;

    for (const row of rows) {
        if (row.status === "failed") {
            failed += 1;
        } else if (row.status === "in_progress") {
            running += 1;
        }
    }

    let level: SloLevel = "ok";

    if (failed > 0) {
        level = "crit";
    } else if (running > 0) {
        level = "warn";
    }

    return { failed, level, running };
};

/** Render the migrations SLO tile's value: the failing/running count when there is one, else `OK`. */
const migrationTileValue = (summary: { failed: number; running: number }, t: TFunction): string => {
    if (summary.failed > 0) {
        return t("{count} failed", { count: summary.failed.toString() });
    }

    if (summary.running > 0) {
        return t("{count} running", { count: summary.running.toString() });
    }

    return t("OK");
};

/** Status-level → dot / value-text classes for the SLO cards and status banner. */
const LEVEL_DOT: Record<HealthLevel, string> = { crit: "bg-destructive", ok: "bg-success", unknown: "bg-muted-foreground", warn: "bg-warning" };
const LEVEL_TEXT: Record<HealthLevel, string> = { crit: "text-destructive", ok: "text-foreground", unknown: "text-foreground", warn: "text-warning" };
const LEVEL_RING: Record<HealthLevel, string> = {
    crit: "bg-destructive/10 text-destructive",
    ok: "bg-success/10 text-success",
    unknown: "bg-muted text-muted-foreground",
    warn: "bg-warning/10 text-warning",
};

/** Rank levels so the worst one wins for the overall health verdict. */
const worstLevel = (levels: ReadonlyArray<HealthLevel>): HealthLevel => (["crit", "warn", "unknown"] as const).find((level) => levels.includes(level)) ?? "ok";

/** A breach stands on what was read; a healthy reading only counts when nothing behind it is missing. */
const unlessUnread = (level: SloLevel, unread: boolean): HealthLevel => (level === "ok" && unread ? "unknown" : level);

/** One SLO as a KPI card: an uppercase label with a status dot, the status-coloured value, and an optional sparkline. */
const SloCard = ({
    chart,
    label,
    level,
    testId,
    value,
}: {
    chart?: ReactNode;
    label: string;
    level: HealthLevel;
    testId: string;
    value: string;
}): ReactElement => (
    <Card className="gap-0 py-0">
        <div className="flex flex-col gap-2.5 p-4">
            <span className="flex items-center gap-1.5 font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", LEVEL_DOT[level])} />
                {label}
            </span>
            <div className="flex items-center justify-between gap-3">
                <span className={cn("truncate text-2xl font-semibold tabular-nums", LEVEL_TEXT[level])} data-testid={testId}>
                    {value}
                </span>
                {chart}
            </div>
        </div>
    </Card>
);

/** The composed, ready-to-render SLO model one cross-shard fetch resolves to. */
interface SloData {
    auth: AuthMetrics | null;
    entries: LogEntry[];
    functions: FunctionCallStat[];
    logsError: null | string;
    metricsError: null | string;
    migrations: MigrationStatusRow[];
    /** Whether at least one shard did not return its migrations. */
    migrationsUnread: boolean;
    scheduler: SchedulerStatus | null;
    /** `false` when the worker has no scheduler at all, so there is no backlog to read. */
    schedulerConfigured: boolean;
    totals: SloTotals;
}

/**
 * Fan out the per-shard reads across `shards` and the global reads against the
 * root shard, then compose the app-level SLO model. Every read is best-effort: an
 * unreachable shard or a rejected signal degrades that part (empty / `—`) without
 * failing the pull. `metricsError` is set only when NOT one shard returned
 * metrics, carrying the root shard's reason.
 */
const loadSloData = async (client: ReturnType<typeof useStudioClient>, rootShard: string, shards: ReadonlyArray<string>): Promise<SloData> => {
    const perShardSettled = await Promise.all(
        shards.map((shard) => {
            const shardOptions = callOptions(shard);

            return Promise.allSettled([
                client.query(GET_METRICS, {}, shardOptions) as Promise<MetricsSnapshot>,
                client.query(GET_FUNCTION_STATS, {}, shardOptions) as Promise<{ functions: FunctionCallStat[] }>,
                client.query(MIGRATION_STATUS, {}, shardOptions) as Promise<{ migrations: MigrationStatusRow[] }>,
            ]);
        }),
    );

    const rootOptions = callOptions(rootShard);
    // The primary scheduler instance only: with one per shard, reading them all would wake every tenant's on each poll.
    // `schedulerStatus` is a client method (not an admin RPC), absent on an older
    // client build, so guard it rather than let an undefined call throw.
    const schedulerStatus = typeof client.schedulerStatus === "function" ? client.schedulerStatus() : Promise.reject(new Error("scheduler status unavailable"));
    const [logs, authMetrics, schedulerState] = await Promise.allSettled([
        client.query(GET_LOGS, {}, rootOptions) as Promise<LogsResult>,
        client.query(GET_AUTH_METRICS, {}, rootOptions) as Promise<AuthMetrics>,
        schedulerStatus,
    ]);

    const perShard: ShardSloResult[] = perShardSettled.map(([m, f, mig]) => {
        return {
            functions: f.status === "fulfilled" ? f.value.functions : [],
            metrics: m.status === "fulfilled" ? m.value : null,
            migrations: mig.status === "fulfilled" ? mig.value.migrations : [],
        };
    });

    const totals = sumShardMetrics(perShard);
    const rootMetrics = perShardSettled[0]?.[0];

    return {
        auth: authMetrics.status === "fulfilled" ? authMetrics.value : null,
        entries: logs.status === "fulfilled" ? logs.value.entries : [],
        functions: mergeFunctionStats(perShard.map((shardResult) => shardResult.functions)),
        logsError: logs.status === "rejected" ? errorMessage(logs.reason) : null,
        metricsError: totals.reachable === 0 && rootMetrics?.status === "rejected" ? errorMessage(rootMetrics.reason) : null,
        migrations: dedupeMigrations(perShard.map((shardResult) => shardResult.migrations)),
        migrationsUnread: perShardSettled.some((settled) => settled[2].status === "rejected"),
        scheduler: schedulerState.status === "fulfilled" ? schedulerState.value : null,
        schedulerConfigured: schedulerState.status === "fulfilled" || errorCode(schedulerState.reason) !== SCHEDULER_NOT_CONFIGURED,
        totals,
    };
};

/** Attempts and failures as parallel series for the auth sparkline. */
const authSeries = (auth: AuthMetrics | null | undefined): { attempts: number[]; failures: number[] } => {
    const buckets = auth?.history ?? [];

    return {
        attempts: buckets.map((bucket) => bucket.attempts),
        failures: buckets.map((bucket) => bucket.failures),
    };
};

/** Classify every service level of one pull; before the first pull lands (`null`) nothing is known. */
const healthLevels = (data: null | SloData): { auth: HealthLevel; backlog: HealthLevel; errorRate: HealthLevel; migrations: HealthLevel } => {
    if (data === null) {
        return { auth: "unknown", backlog: "unknown", errorRate: "unknown", migrations: "unknown" };
    }

    const { auth, migrations, migrationsUnread, scheduler, schedulerConfigured, totals } = data;
    const errorRate = totals.requests === 0 ? 0 : totals.errors / totals.requests;

    return {
        auth: auth === null ? "unknown" : rateLevel(auth.failureRate, AUTH_FAIL_WARN, AUTH_FAIL_CRIT),
        backlog: unlessUnread(countLevel(scheduler?.backlog ?? 0, BACKLOG_WARN, BACKLOG_CRIT), scheduler === null && schedulerConfigured),
        errorRate: unlessUnread(rateLevel(errorRate, REQUEST_ERROR_WARN, REQUEST_ERROR_CRIT), totals.failed > 0),
        migrations: unlessUnread(migrationSummary(migrations).level, migrationsUnread),
    };
};

/** The banner's verdict line and its explanation for each overall level. */
const statusCopy = (overall: HealthLevel, loading: boolean, t: ReturnType<typeof useT>): { description: string; label: string } => {
    if (overall === "crit") {
        return { description: t("One or more service levels are breached."), label: t("Critical") };
    }

    if (overall === "warn") {
        return { description: t("Some service levels need attention."), label: t("Degraded") };
    }

    if (overall === "unknown") {
        return { description: loading ? t("Loading…") : t("Some health signals could not be read."), label: t("Status unknown") };
    }

    return { description: t("All service levels are within target."), label: t("All systems healthy") };
};

/** The at-a-glance verdict plus headline throughput, error rate and connection state. */
const HealthStatusBanner = ({
    errorLevel,
    liveError,
    metricsError,
    overall,
    requestSeries,
    totals,
}: {
    readonly errorLevel: HealthLevel;
    readonly liveError: string | undefined;
    readonly metricsError: null | string;
    readonly overall: HealthLevel;
    readonly requestSeries: ReadonlyArray<number>;
    readonly totals: SloTotals | null;
}): ReactElement => {
    const t = useT();
    const { description: statusDescription, label: statusLabel } = statusCopy(overall, totals === null, t);

    return (
        <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="flex items-center gap-3">
                    <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", LEVEL_RING[overall])}>
                        <span className={cn("size-3 rounded-full", LEVEL_DOT[overall])} />
                    </span>
                    <div className="grid leading-tight">
                        <span className="text-sm font-semibold text-foreground" data-testid="hl-status">
                            {statusLabel}
                        </span>
                        <span className="text-[13px] text-muted-foreground">{statusDescription}</span>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                    <div className="text-end">
                        <div className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{t("Requests")}</div>
                        <div className="flex items-center justify-end gap-2">
                            {requestSeries.length >= 2 && (
                                <Sparkline
                                    ariaLabel={t("Requests over time")}
                                    className="h-6 w-20 text-foreground"
                                    series={requestSeries}
                                    testId="hl-spark-requests"
                                />
                            )}
                            <span className="text-lg font-semibold tabular-nums text-foreground" data-testid="hl-requests">
                                {totals === null || totals.reachable === 0 ? "—" : totals.requests.toString()}
                            </span>
                        </div>
                    </div>
                    <span aria-hidden="true" className="h-9 w-px bg-border" />
                    <div className="text-end">
                        <div className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{t("Error rate")}</div>
                        <div className={cn("text-lg font-semibold tabular-nums", LEVEL_TEXT[errorLevel])} data-testid="hl-error-rate">
                            {totals === null ? "—" : ratePercent(totals.errors, totals.requests)}
                        </div>
                    </div>
                    <span aria-hidden="true" className="h-9 w-px bg-border" />
                    <div className="flex items-center gap-2">
                        <ConnectionBadge />
                        <LiveError message={liveError} prefix="hl" />
                    </div>
                </div>
            </div>
            {metricsError !== null && (
                <div className="border-t border-border bg-destructive/5 px-4 py-2 text-sm text-destructive" data-testid="hl-metrics-error" role="alert">
                    {metricsError}
                </div>
            )}
            {metricsError === null && totals !== null && totals.failed > 0 && (
                <div className="border-t border-border bg-warning/5 px-4 py-2 text-sm text-muted-foreground" data-testid="hl-shards-failed">
                    {t("Shards that could not be read, and are missing from these totals: {count}", { count: totals.failed })}
                </div>
            )}
            {metricsError === null && totals?.historyTruncated === true && (
                <div className="border-t border-border bg-warning/5 px-4 py-2 text-sm text-muted-foreground" data-testid="hl-history-truncated">
                    {t("Showing a partial request/error history — one or more shards have more data than the trend chart can display.")}
                </div>
            )}
        </Card>
    );
};

/** Every shard key the studio remembers having browsed. */
const ShardsSeenCard = ({ shards }: { readonly shards: ReadonlyArray<string> }): ReactElement => {
    const t = useT();

    return (
        <Card className="gap-0 py-0">
            <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                <span className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">{t("Shards seen")}</span>
                <Badge data-testid="hl-shard-count" variant="outline">
                    {shards.length}
                </Badge>
            </header>
            {shards.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 p-4">
                    {shards.map((shard) => (
                        <li data-testid="hl-shard" key={shard}>
                            <Badge variant="secondary">{shard}</Badge>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
};

/**
 * App-level health & SLO overview. On top of the original single-shard snapshot
 * (recent errors, request/error counts, shards seen) it composes the
 * lunora-attributed SLO signals the studio can already reach — app error
 * rate, auth-failure rate, scheduler backlog, and migration status — each with a
 * status badge, plus durable request/error and auth sparklines, and a
 * worst-first per-function error-rate list. None of this is CF's per-Worker
 * charting: it is attributed to lunora functions, the auth flow, and the
 * scheduler/migration subsystems.
 *
 * Every read is independent and best-effort (via `Promise.allSettled`): a
 * missing `LUNORA_ADMIN_TOKEN`, an unconfigured scheduler, or a cold instance
 * degrades that one tile to `—` without blanking the rest. The overview is always
 * live: a root-shard `getMetrics` subscription drives a full cross-shard re-pull
 * on every write-flush (coalesced so a burst yields at most one in-flight pull).
 */
export const HealthPanel = ({ initialShardKey }: HealthPanelProps): ReactElement => {
    const client = useStudioClient();
    const shardScope = useShardScope();
    const t = useT();

    // `null` until the first pull lands.
    const [data, setData] = useState<null | SloData>(null);

    // Recently-visited shard keys the studio remembers — read once on mount.
    const [recentShards] = useState<string[]>(() => loadRecentShards(shardScope));

    // Guard against overlapping refreshes (a live push landing mid-fan-out).
    const inFlightRef = useRef(false);
    // Bumped whenever `refresh` is replaced (a new shard prop or client) and on
    // unmount. A fan-out from an older generation neither paints nor keeps holding
    // `inFlightRef`, so the new shard's first load is not skipped behind it.
    const generationRef = useRef(0);

    // Cadence cap for the live fan-out: a cross-shard re-pull is expensive, so a
    // burst of write-flush pushes runs at most one fan-out per interval (leading +
    // one trailing), on top of the `inFlightRef` concurrency guard.
    const lastFanOutRef = useRef(0);
    const trailingTimerRef = useRef<null | ReturnType<typeof setTimeout>>(null);

    const rootShard = initialShardKey ?? "";

    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- identity is behaviour: an effect and the fan-out timer depend on this, so a fresh one re-fires them every render
    const refresh = useCallback(async (): Promise<void> => {
        if (inFlightRef.current) {
            return;
        }

        inFlightRef.current = true;

        const generation = generationRef.current;

        // Per-shard signals (metrics, function stats, migrations) sum across the
        // best-effort "shards we know about" set — DOs aren't enumerable, so it's
        // root + current + recently-visited. The global signals (logs buffer, auth
        // metrics, scheduler backlog) live on the root shard / worker, read once.
        const result = await loadSloData(client, rootShard, shardsToAggregate(rootShard, recentShards));

        if (generation !== generationRef.current) {
            return;
        }

        setData(result);

        inFlightRef.current = false;
        // react-doctor-disable-next-line react-doctor/exhaustive-deps -- `rootShard` is derived from the prop and listed in the deps
    }, [client, recentShards, rootShard]);

    useEffect(() => {
        fireAndForget(refresh());

        return () => {
            generationRef.current += 1;
            inFlightRef.current = false;

            // A pending trailing run holds the previous `refresh`, i.e. the previous shard.
            if (trailingTimerRef.current !== null) {
                clearTimeout(trailingTimerRef.current);
                trailingTimerRef.current = null;
            }
        };
    }, [refresh]);

    const scheduleFanOut = (): void => {
        const elapsed = Date.now() - lastFanOutRef.current;

        // Leading edge: enough time has passed, run immediately.
        if (elapsed >= MIN_FANOUT_INTERVAL_MS) {
            lastFanOutRef.current = Date.now();
            fireAndForget(refresh());

            return;
        }

        // Within the cooldown: coalesce the rest of the burst into one trailing run
        // at the interval edge (only if one isn't already scheduled).
        // An explicit `if`, not `??=`: React Compiler cannot lower `??=`, and one
        // unsupported operator bails the WHOLE component out of auto-memoization.
        // The ref is `null | Timeout`, so the two forms are equivalent, and the
        // compiler bail-out costs more than the extra line reads.
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- `??=` is unsupported by React Compiler's HIR lowering; see above
        if (trailingTimerRef.current === null) {
            trailingTimerRef.current = setTimeout(() => {
                trailingTimerRef.current = null;
                lastFanOutRef.current = Date.now();
                fireAndForget(refresh());
            }, MIN_FANOUT_INTERVAL_MS - elapsed);
        }
    };

    // Live channel: always on. A root-shard `getMetrics` subscription (re-pushed on
    // every write-flush) drives a cross-shard re-pull, rate-limited by
    // `scheduleFanOut` and the `inFlightRef` concurrency guard. `liveError` holds a
    // rejection message (e.g. missing admin token) so the overview can say why it
    // stopped updating; the one-shot seed `data` is otherwise unused here — its
    // only role is to tick `scheduleFanOut` when a fresh push lands.
    const { data: liveMetrics, liveError } = useAdminQuery<MetricsSnapshot>(ADMIN_FUNCTIONS.getMetrics, {}, { live: true, shardKey: rootShard });

    // Each fresh `getMetrics` push (one-shot seed or a live write-flush) schedules a
    // coalesced cross-shard fan-out. Folding a stream of pushes into the fan-out
    // cadence can only happen as each value lands, so this stays an effect.
    useEffect(() => {
        if (liveMetrics === undefined) {
            return;
        }

        scheduleFanOut();
        // `scheduleFanOut` reads only refs + the stable `refresh`; re-run per push.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally keyed on the live push, not the (stable) scheduler closure.
    }, [liveMetrics]);

    // Entries arrive newest-first from the buffer.
    const recentErrors = (data?.entries ?? []).filter((entry) => entry.level === "error");
    const topErrors = recentErrors.slice(0, RECENT_ERROR_LIMIT);

    const auth = data?.auth ?? null;
    const scheduler = data?.scheduler ?? null;
    const totals = data?.totals ?? null;
    const trend = requestErrorSeries(totals?.history);
    const authTrend = authSeries(auth);

    // Functions that have run, worst error-rate first, then by call volume.
    const worstFunctions = (data?.functions ?? [])
        .filter((stat) => stat.calls > 0)
        .toSorted((a, b) => b.errors / b.calls - a.errors / a.calls || b.calls - a.calls)
        .slice(0, TOP_FUNCTION_LIMIT);

    const levels = healthLevels(data);

    return (
        <div className="flex flex-col gap-6" data-testid="lunora-health">
            {/* Overall status banner — the at-a-glance verdict plus headline throughput. */}
            <HealthStatusBanner
                errorLevel={levels.errorRate}
                liveError={liveError}
                metricsError={data?.metricsError ?? null}
                overall={worstLevel(Object.values(levels))}
                requestSeries={trend.requests}
                totals={totals}
            />

            {/* Service-level KPIs — status-coloured, with trend sparklines. */}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="hl-slo">
                <SloCard
                    chart={
                        trend.errors.length >= 2 ? (
                            <Sparkline ariaLabel={t("Errors over time")} className="h-7 w-20 text-destructive" series={trend.errors} testId="hl-spark-errors" />
                        ) : undefined
                    }
                    label={t("Error rate")}
                    level={levels.errorRate}
                    testId="hl-slo-errorrate"
                    value={totals === null ? "—" : ratePercent(totals.errors, totals.requests)}
                />
                <SloCard
                    chart={
                        authTrend.failures.length >= 2 ? (
                            <Sparkline
                                ariaLabel={t("Auth failures over time")}
                                className="h-7 w-20 text-destructive"
                                series={authTrend.failures}
                                testId="hl-spark-auth"
                            />
                        ) : undefined
                    }
                    label={t("Auth failures")}
                    level={levels.auth}
                    testId="hl-slo-auth"
                    value={auth === null ? "—" : ratePercent(auth.failures, auth.attempts)}
                />
                <SloCard
                    label={t("Scheduler backlog")}
                    level={levels.backlog}
                    testId="hl-slo-backlog"
                    value={scheduler === null ? "—" : scheduler.backlog.toString()}
                />
                <SloCard
                    label={t("Migrations")}
                    level={levels.migrations}
                    testId="hl-slo-migrations"
                    value={levels.migrations === "unknown" ? "—" : migrationTileValue(migrationSummary(data?.migrations ?? []), t)}
                />
            </div>

            {/* Functions by error rate + recent errors, side by side. */}
            <HealthDigest errorCount={recentErrors.length} logsError={data?.logsError ?? null} topErrors={topErrors} worstFunctions={worstFunctions} />

            <ShardsSeenCard shards={recentShards} />
        </div>
    );
};

export type { HealthPanelProps };
