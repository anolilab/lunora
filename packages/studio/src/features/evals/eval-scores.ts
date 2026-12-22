/**
 * Pull eval scores out of the two places `recordEvaluation` emits them.
 *
 * Both halves matter and neither is redundant: the **durable** half is the
 * `gen_ai.evaluation.<name>.score` metric series, persisted in per-minute
 * buckets, which is the only thing that can back a trend across a hibernation.
 * The **live** half is the same key as a span attribute in the shard's bounded
 * trace ring — no history, but it carries the trace id, which is what makes a
 * score clickable back to the generation that earned it.
 */
import type { MetricHistoryPoint, MetricHistoryResult, TraceSummary } from "../../lib/admin";

/** Min/mean/max over raw scores — the live-ring fallback when no durable buckets exist. */
const summarise = (values: ReadonlyArray<number>): undefined | { max: number; mean: number; min: number } =>
    values.length === 0
        ? undefined
        : { max: Math.max(...values), mean: values.reduce((total, value) => total + value, 0) / values.length, min: Math.min(...values) };

/** `gen_ai.evaluation.<name>.score` — the name is the capture group. */
const SCORE_KEY = /^gen_ai\.evaluation\.(.+)\.score$/u;

/** One score observed on a trace span: the live, clickable half. */
export interface EvalRun {
    /** Categorical verdict from the sibling `.label` attribute, when the scorer emitted one. */
    label?: string;
    /** Eval name (the key's middle segment). */
    name: string;
    score: number;
    /** The span that carried the score — names the generation being graded. */
    spanName: string;
    startTs: number;
    /** Trace the span belongs to, for the "open in Traces" hand-off. */
    traceId: string;
}

/** One minute of an eval's scores. `last` is absent when several labels scored in that minute: a bucket does not say which came last. */
export type EvalPoint = Omit<MetricHistoryPoint, "last"> & { last?: number };

/** One eval's durable trend: its per-minute buckets, oldest first. */
export interface EvalTrend {
    name: string;
    points: EvalPoint[];
}

/** Everything the panel shows for one eval, live and durable halves joined by name. */
export interface EvalCard {
    /** Most recent score, whichever half saw it last. */
    latest?: number;
    max?: number;
    mean?: number;
    min?: number;
    name: string;
    /** Buckets for the sparkline; empty when only live scores exist. */
    points: EvalPoint[];
    /** Recent individual runs, newest first — each links to its trace. */
    runs: EvalRun[];
}

/** Extract every eval score carried by a trace span's attributes. */
export const extractEvalRuns = (traces: ReadonlyArray<TraceSummary>): EvalRun[] => {
    const runs: EvalRun[] = [];

    for (const trace of traces) {
        for (const span of trace.spans) {
            for (const [key, value] of Object.entries(span.attributes ?? {})) {
                const matched = SCORE_KEY.exec(key);

                if (!matched || typeof value !== "number") {
                    continue;
                }

                const name = matched[1] as string;
                const label = span.attributes?.[`gen_ai.evaluation.${name}.label`];

                runs.push({
                    ...(typeof label === "string" ? { label } : {}),
                    name,
                    score: value,
                    spanName: span.name,
                    // Spans carry an offset from the trace anchor, not a wall clock.
                    startTs: trace.startTs + span.offsetMs,
                    traceId: trace.traceId,
                });
            }
        }
    }

    return runs.toSorted((a, b) => b.startTs - a.startTs);
};

/**
 * Extract the durable trend for every eval that has one. The verdict label is a
 * metric attribute, so each label is a series of its own; they fold into one
 * trend per eval, bucket by bucket.
 */
export const extractEvalTrends = (history: MetricHistoryResult | undefined): EvalTrend[] => {
    const bucketsByName = new Map<string, Map<number, EvalPoint>>();

    for (const series of history?.series ?? []) {
        const matched = SCORE_KEY.exec(series.name);

        if (!matched) {
            continue;
        }

        const name = matched[1] as string;
        const buckets = bucketsByName.get(name) ?? new Map<number, EvalPoint>();

        bucketsByName.set(name, buckets);

        for (const point of series.points) {
            const existing = buckets.get(point.bucketMs);

            buckets.set(
                point.bucketMs,
                existing === undefined
                    ? point
                    : {
                          bucketMs: point.bucketMs,
                          count: existing.count + point.count,
                          max: Math.max(existing.max, point.max),
                          min: Math.min(existing.min, point.min),
                          sum: existing.sum + point.sum,
                      },
            );
        }
    }

    return [...bucketsByName].map(([name, buckets]) => {
        return { name, points: [...buckets.values()].toSorted((a, b) => a.bucketMs - b.bucketMs) };
    });
};

/**
 * Join the two halves into one card per eval name.
 *
 * The summary (min/mean/max) prefers the durable buckets when they exist and
 * falls back to the live ring otherwise, so an app that has not passed
 * `ctx.metrics` to `recordEvaluation` still gets a useful panel — just without
 * a trend that survives a restart.
 */
export const buildEvalCards = (runs: ReadonlyArray<EvalRun>, trends: ReadonlyArray<EvalTrend>): EvalCard[] => {
    const names = new Set<string>([...runs.map((run) => run.name), ...trends.map((trend) => trend.name)]);
    const cards: EvalCard[] = [];

    for (const name of names) {
        const ownRuns = runs.filter((run) => run.name === name);
        const points = trends.find((trend) => trend.name === name)?.points ?? [];
        const latest = points.at(-1)?.last ?? ownRuns[0]?.score;
        // A bucket is an aggregate, not a sample: `last` is only its final score.
        // Summarising a bucket holding 0 and 1 by its `last` reports a minimum of
        // 1 and a mean of 1 — both wrong, and wrong in the flattering direction.
        // The bucket carries `min`/`max`/`sum`/`count` precisely for this.
        const summary =
            points.length > 0
                ? {
                      max: Math.max(...points.map((point) => point.max)),
                      mean: points.reduce((total, point) => total + point.sum, 0) / points.reduce((total, point) => total + point.count, 0),
                      min: Math.min(...points.map((point) => point.min)),
                  }
                : summarise(ownRuns.map((run) => run.score));

        cards.push({
            ...(latest === undefined ? {} : { latest }),
            ...summary,
            name,
            points,
            runs: ownRuns,
        });
    }

    return cards.toSorted((a, b) => a.name.localeCompare(b.name));
};
