/**
 * Read-back of tenant **request traffic** from the metering Analytics Engine
 * dataset — the source behind the Traffic tab (visitors by country, top paths,
 * response codes, and volume/bytes/latency over time).
 *
 * The write side is `src/targets/cloudflare-wfp/analytics.ts`'s `recordRequestUsage`, called
 * once per dispatched request:
 * `blob1=script`, `blob2=plan`, `blob3=outcome`, `blob4=route`, `blob5=country`,
 * `blob6=hostname`, `blob7=status`, `double1=count`, `double2=durationMs`,
 * `double3=responseBytes`, `index1=script`.
 *
 * **Org scoping is by script name and time.** The dataset carries no
 * organization dimension — it is the billing meter, keyed on `index1=script`.
 * A script name is an alias, and an alias changes hands (`src/deploy/tenure.ts`),
 * so a name alone does not scope a read to one organization. Every read takes
 * the caller's scripts, each with the span the caller held it, and filters on
 * both: a script held over the whole window goes in `index1 IN ($script0, …)`,
 * one held for part of it gets its own `(index1 = … AND timestamp …)` group.
 * Every value is a bound parameter.
 *
 * **Sampling — the honest limit.** AE retains one row in place of many past a
 * write rate, each carrying the sample interval it stands in for. Every
 * aggregate below is therefore sample-weighted — the Analytics SQL dialect applies
 * the weight to `COUNT`, `SUM` and `AVG` itself: counts are `COUNT(*)` (exact,
 * because the dispatcher writes exactly one point per request), summed values are
 * `SUM(value)`, and averages are the weighted `AVG(value)`. What
 * you cannot get from here is a true percentile — a p95 over sampled rows is a
 * number nobody should page on, so latency percentiles are read from the
 * unsampled `observations` span store instead (see `lunora/traffic.ts`).
 *
 * Query building and row folding are pure and unit-tested; `fetch` is injected
 * so the read path never touches the network in tests. Every value a request
 * supplies — script names, the hostname, the window — is a bound `$name`
 * parameter, never SQL text.
 * @see https://developers.cloudflare.com/analytics/sql-api/sql-reference/functions/#adaptive-sampling
 */
import type { AnalyticsSqlRequest } from "@lunora/bindings/analytics-sql";

import type { TenureSpan } from "../deploy/tenure";
import type { AnalyticsSqlCredentials } from "./ae-sql";
import { analyticsEngineTable, bucketExpression, createRestAnalyticsSql, isoSeconds } from "./ae-sql";

/** Default look-back when the caller gives no `from` (24 h) — matches the metrics reader. */
export const DEFAULT_TRAFFIC_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Default bucket width for the volume series (15 min) — ~96 points over 24 h. */
export const DEFAULT_TRAFFIC_BUCKET_MS = 15 * 60 * 1000;

/** Hard cap on rows returned per dimension breakdown (bounds the response and the UI list). */
export const MAX_TRAFFIC_ROWS = 40;

/** Ceiling on script names accepted in one read — bounds the generated `IN (…)` list. */
export const MAX_TRAFFIC_SCRIPTS = 200;

/**
 * The dimension a breakdown groups on, mapped to its blob position.
 *
 * Named rather than passed as a raw column so a caller can never interpolate an
 * arbitrary expression into the `GROUP BY` — the values are a closed set here,
 * not a string that arrives from a request.
 */
export const TRAFFIC_DIMENSIONS = {
    country: "blob5",
    hostname: "blob6",
    route: "blob4",
    status: "blob7",
} as const;

/** A groupable traffic dimension. */
export type TrafficDimension = keyof typeof TRAFFIC_DIMENSIONS;

/** One script held for part of the read window, with the span it was held (epoch seconds, `(sinceSec, toSec]`). */
export interface TrafficScriptWindow {
    name: string;
    sinceSec: number;
    toSec: number;
}

/** Shared filters for every traffic read: the window, the org's scripts, and an optional domain. */
export interface TrafficFilter {
    /** AE dataset the dispatcher meters into. */
    dataset: string;
    /** Restrict to one hostname (the Traffic tab's domain filter); omitted → all domains. */
    hostname?: string;
    /** Scripts the org held over the whole window. With {@link scriptWindows} empty too, the read matches nothing. */
    scriptNames: ReadonlyArray<string>;
    /** Scripts the org held for only part of the window, each read over its own span. */
    scriptWindows?: ReadonlyArray<TrafficScriptWindow>;
    /** Lower bound (epoch seconds, exclusive). */
    sinceSec: number;
    /** Upper bound (epoch seconds, inclusive). */
    toSec: number;
}

/** One traffic statement plus its bound values — what `ctx.analyticsSql.query` takes. */
export type TrafficQuery = AnalyticsSqlRequest & { params: Record<string, string> };

/**
 * The `WHERE` shared by every query here — window, org scope, optional domain —
 * with the values it binds. Each script name gets its own `$scriptN` placeholder,
 * and a windowed script its own `$windowSinceN` / `$windowToN`; together capped
 * at {@link MAX_TRAFFIC_SCRIPTS}.
 */
const whereClause = (filter: TrafficFilter): { params: Record<string, string>; sql: string } => {
    const params: Record<string, string> = { since: isoSeconds(filter.sinceSec), to: isoSeconds(filter.toSec) };
    const names = filter.scriptNames.slice(0, MAX_TRAFFIC_SCRIPTS);
    const placeholders = names.map((name, index) => {
        params[`script${String(index)}`] = name;

        return `$script${String(index)}`;
    });
    const windowed = (filter.scriptWindows ?? []).slice(0, MAX_TRAFFIC_SCRIPTS - names.length).map((window, offset) => {
        const index = String(names.length + offset);

        params[`script${index}`] = window.name;
        params[`windowSince${index}`] = isoSeconds(window.sinceSec);
        params[`windowTo${index}`] = isoSeconds(window.toSec);

        return `(index1 = $script${index} AND timestamp > $windowSince${index} AND timestamp <= $windowTo${index})`;
    });
    const scopes = [...(placeholders.length > 0 || windowed.length === 0 ? [`index1 IN (${placeholders.join(", ")})`] : []), ...windowed];
    const scope = scopes.length === 1 ? scopes.join("") : `(${scopes.join(" OR ")})`;

    let domain = "";

    if (filter.hostname !== undefined) {
        params.hostname = filter.hostname;
        domain = " AND blob6 = $hostname";
    }

    return { params, sql: `WHERE timestamp > $since AND timestamp <= $to AND ${scope}${domain}` };
};

/** A positive integer `LIMIT` literal — the dialect takes no parameter there. */
const limitClause = (limit: number): string => `LIMIT ${String(Math.max(Math.floor(limit), 1))}`;

/**
 * Build the breakdown query for one dimension — request count per distinct value,
 * biggest first.
 *
 * The sample-weighted `COUNT(*)` rather than `SUM(double1)`: the dispatcher writes
 * one point per request, so counting the events each retained row stands in for is
 * the exact count, while summing the bare count under-reports by the sample
 * factor — and sampling engages precisely during the traffic spikes an operator
 * opened this page to look at.
 */
export const buildTrafficDimensionQuery = (filter: TrafficFilter, dimension: TrafficDimension, limit = MAX_TRAFFIC_ROWS): TrafficQuery => {
    const where = whereClause(filter);

    return {
        params: where.params,
        query: [
            `SELECT ${TRAFFIC_DIMENSIONS[dimension]} AS key, COUNT(*) AS requests`,
            `FROM ${analyticsEngineTable(filter.dataset)}`,
            where.sql,
            "GROUP BY key",
            "ORDER BY requests DESC",
            limitClause(limit),
        ].join(" "),
    };
};

/**
 * Build the response-code query — grouped on class AND exact code, so the UI can
 * render the nested "2xx → 200 / 204" shape from one read.
 *
 * The class is stored rather than derived in SQL because it is already a blob:
 * `recordRequestUsage` writes both, and grouping on a stored low-cardinality
 * value beats a string expression over every row.
 */
export const buildTrafficStatusQuery = (filter: TrafficFilter, limit = MAX_TRAFFIC_ROWS): TrafficQuery => {
    const where = whereClause(filter);

    return {
        params: where.params,
        query: [
            "SELECT blob3 AS class, blob7 AS code, COUNT(*) AS requests",
            `FROM ${analyticsEngineTable(filter.dataset)}`,
            where.sql,
            "GROUP BY class, code",
            "ORDER BY requests DESC",
            limitClause(limit),
        ].join(" "),
    };
};

/**
 * Build the volume-over-time query — requests, bytes and mean duration per bucket.
 *
 * The dialect sample-weights `SUM` and `AVG` itself, so `SUM(double3)` is the
 * old `SUM(double3 * _sample_interval)` and `AVG(double2)` the weighted mean
 * `SUM(v * i) / SUM(i)`: a plain average over retained rows would silently weight
 * a heavily-sampled minute the same as a quiet one, which inverts exactly the
 * spike an operator is looking for.
 */
export const buildTrafficSeriesQuery = (filter: TrafficFilter, bucketSec: number): TrafficQuery => {
    const where = whereClause(filter);

    return {
        params: where.params,
        query: [
            `SELECT ${bucketExpression(bucketSec)} AS bucket, COUNT(*) AS requests, SUM(double3) AS bytes, AVG(double2) AS avgDurationMs`,
            `FROM ${analyticsEngineTable(filter.dataset)}`,
            where.sql,
            "GROUP BY bucket",
            "ORDER BY bucket",
        ].join(" "),
    };
};

/** Coerce an AE cell (the SQL API can return 64-bit numbers as numeric strings) to a finite number. */
const asNumber = (value: unknown): number => {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);

        return Number.isFinite(parsed) ? parsed : 0;
    }

    return 0;
};

const asString = (value: unknown): string => (typeof value === "string" ? value : "");

/** One row of a dimension breakdown: the value, its request count, and its share of the window. */
export interface TrafficBreakdownRow {
    key: string;
    requests: number;
    /** Fraction of the returned window's requests, `0`–`1`. Precomputed so every consumer agrees. */
    share: number;
}

/**
 * Fold breakdown rows, dropping empties and computing each row's share.
 *
 * Share is over the SUM OF RETURNED ROWS, not the window total — the query is
 * `LIMIT`ed, so a page of the top 40 countries does not know about the tail. The
 * UI states the row count alongside, which is the honest framing ("110.2K
 * requests from 35 countries") rather than implying the list is exhaustive.
 */
export const foldTrafficBreakdown = (rows: ReadonlyArray<Record<string, unknown>>): TrafficBreakdownRow[] => {
    const kept = rows
        .map((row) => {
            return { key: asString(row.key), requests: asNumber(row.requests) };
        })
        .filter((row) => row.key !== "" && row.requests > 0);
    const total = kept.reduce((sum, row) => sum + row.requests, 0);

    return kept.map((row) => {
        return { ...row, share: total === 0 ? 0 : row.requests / total };
    });
};

/** One response class with the exact codes inside it, biggest first. */
export interface TrafficStatusClass {
    class: string;
    codes: { code: string; requests: number }[];
    requests: number;
}

/** Fold `(class, code)` rows into per-class groups with their codes nested and summed. */
export const foldTrafficStatus = (rows: ReadonlyArray<Record<string, unknown>>): TrafficStatusClass[] => {
    const byClass = new Map<string, TrafficStatusClass>();

    for (const row of rows) {
        const className = asString(row.class);
        const requests = asNumber(row.requests);

        if (className === "" || requests <= 0) {
            continue;
        }

        const group = byClass.get(className) ?? { class: className, codes: [], requests: 0 };

        group.requests += requests;

        const code = asString(row.code);

        if (code !== "" && code !== "unknown") {
            group.codes.push({ code, requests });
        }

        byClass.set(className, group);
    }

    for (const group of byClass.values()) {
        group.codes.sort((a, b) => b.requests - a.requests);
    }

    return [...byClass.values()].toSorted((a, b) => a.class.localeCompare(b.class));
};

/** One bucket of the volume series. */
export interface TrafficSeriesPoint {
    avgDurationMs: number;
    bytes: number;
    requests: number;
    /** Bucket start, epoch ms. */
    t: number;
}

/** Fold series rows; the bucket comes back as epoch **seconds** (`toUnixTimestamp`). */
export const foldTrafficSeries = (rows: ReadonlyArray<Record<string, unknown>>): TrafficSeriesPoint[] =>
    rows.map((row) => {
        return {
            avgDurationMs: asNumber(row.avgDurationMs),
            bytes: asNumber(row.bytes),
            requests: asNumber(row.requests),
            t: asNumber(row.bucket) * 1000,
        };
    });

/** Everything the Traffic tab renders, from one reader call. */
export interface TrafficSnapshot {
    countries: TrafficBreakdownRow[];
    hostnames: TrafficBreakdownRow[];
    routes: TrafficBreakdownRow[];
    series: TrafficSeriesPoint[];
    statuses: TrafficStatusClass[];
    /** Total requests across the returned country rows — the panel's headline number. */
    totalRequests: number;
}

/** One script to read, over the span (epoch ms, `(sinceMs, untilMs]`) the caller held it. */
export type TrafficScript = TenureSpan & { name: string };

/** Read a traffic snapshot for a set of scripts, each over its own span. */
export interface TrafficReader {
    readSnapshot: (input: { hostname?: string; scripts: ReadonlyArray<TrafficScript> }) => Promise<TrafficSnapshot>;
}

/** Options for {@link createTrafficReader}: account creds + dataset (+ injectable `fetch`/bucket). */
export interface TrafficReaderOptions extends AnalyticsSqlCredentials {
    /** Bucket width in ms; defaults to {@link DEFAULT_TRAFFIC_BUCKET_MS}. */
    bucketMs?: number;
    /** The metering dataset the dispatcher writes to. */
    dataset: string;
}

/** An empty snapshot — the shape every degraded path returns rather than throwing. */
const EMPTY_SNAPSHOT: TrafficSnapshot = { countries: [], hostnames: [], routes: [], series: [], statuses: [], totalRequests: 0 };

/**
 * HTTP {@link TrafficReader} over the Analytics SQL API (the same read path as the usage
 * and metrics readers). Runs at the edge — it needs the account API token.
 *
 * The five reads are issued together rather than sequentially: they share a
 * `WHERE` and nothing depends on another's result, so serializing them would
 * multiply the tab's latency by five for no benefit.
 */
export const createTrafficReader = (options: TrafficReaderOptions): TrafficReader => {
    const sql = createRestAnalyticsSql(options);
    const run = async (request: TrafficQuery) => sql.query(request.query, request.params);
    const bucketSec = Math.max(Math.floor((options.bucketMs ?? DEFAULT_TRAFFIC_BUCKET_MS) / 1000), 1);

    return {
        readSnapshot: async ({ hostname, scripts }) => {
            const spans = scripts
                .map((script) => {
                    return { name: script.name, sinceSec: Math.floor(script.sinceMs / 1000), toSec: Math.floor(script.untilMs / 1000) };
                })
                .filter((script) => script.toSec > script.sinceSec);

            // No scripts means the org held nothing in the window, and `index1 IN ()` is
            // not valid SQL (`IN` takes a non-empty list) — answer without a round trip rather than building it.
            if (spans.length === 0) {
                return EMPTY_SNAPSHOT;
            }

            // The outer bounds are the hull of the spans; a script held across all of
            // it needs no window of its own, which keeps the common read unchanged.
            const sinceSec = Math.min(...spans.map((script) => script.sinceSec));
            const toSec = Math.max(...spans.map((script) => script.toSec));
            const whole = (script: TrafficScriptWindow): boolean => script.sinceSec <= sinceSec && script.toSec >= toSec;
            const scriptNames = spans.filter((script) => whole(script)).map((script) => script.name);
            const scriptWindows = spans.filter((script) => !whole(script));
            const filter: TrafficFilter = {
                dataset: options.dataset,
                scriptNames,
                scriptWindows,
                sinceSec,
                toSec,
                ...(hostname === undefined ? {} : { hostname }),
            };

            // The hostname breakdown deliberately ignores the hostname filter. It IS
            // the filter's option list, so narrowing it to the selected domain would
            // leave the picker holding exactly one choice the moment you used it —
            // and it is also the only view that answers "how does my traffic split
            // across my domains", which a filtered read cannot.
            const unfiltered: TrafficFilter = { dataset: filter.dataset, scriptNames, scriptWindows, sinceSec, toSec };

            const [countries, routes, hostnames, statuses, series] = await Promise.all([
                run(buildTrafficDimensionQuery(filter, "country")),
                run(buildTrafficDimensionQuery(filter, "route")),
                run(buildTrafficDimensionQuery(unfiltered, "hostname")),
                run(buildTrafficStatusQuery(filter)),
                run(buildTrafficSeriesQuery(filter, bucketSec)),
            ]);

            const countryRows = foldTrafficBreakdown(countries.rows);

            return {
                countries: countryRows,
                hostnames: foldTrafficBreakdown(hostnames.rows),
                routes: foldTrafficBreakdown(routes.rows),
                series: foldTrafficSeries(series.rows),
                statuses: foldTrafficStatus(statuses.rows),
                totalRequests: countryRows.reduce((sum, row) => sum + row.requests, 0),
            };
        },
    };
};
