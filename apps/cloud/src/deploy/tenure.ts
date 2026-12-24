/**
 * When an organization held a script name. A script name is an alias, and an
 * alias changes hands: teardown releases it, another organization may claim it
 * after the cooldown, and the previous holder's `destroyed` rows stay for 30
 * days. Everything keyed by the bare script name (the metering dataset, usage
 * readback, firewall events by hostname) has to be read through these spans, or
 * it covers the other holder's time too.
 */

/** A deployment row as far as its tenure goes. Optional columns read back from D1 as `null`. */
export interface TenureRow {
    createdAt?: null | number;
    destroyedAt?: null | number;
    status: string;
    updatedAt?: null | number;
}

/** A time span in epoch ms; `untilMs` is `Infinity` while it is still held. */
export interface TenureSpan {
    sinceMs: number;
    untilMs: number;
}

/**
 * The span one row held its script name: from its creation until it was
 * destroyed, or still open. A row destroyed without a `destroyedAt` (a path that
 * did not stamp it) ends at its `updatedAt`, which is never earlier: the claim
 * cooldown is measured from the previous rows' `updatedAt`
 * (`lunora/deployment-aliases.ts`), so no other holder starts before it.
 */
export const rowTenure = (row: TenureRow): TenureSpan => {
    const sinceMs = row.createdAt ?? 0;

    return {
        sinceMs,
        untilMs: row.status === "destroyed" ? (row.destroyedAt ?? row.updatedAt ?? sinceMs) : Number.POSITIVE_INFINITY,
    };
};

/**
 * The union of `spans`, merged and ascending. A union rather than first start
 * to last end: an organization that released an alias and later claimed it
 * again did not hold it in between.
 */
export const mergeSpans = (spans: ReadonlyArray<TenureSpan>): TenureSpan[] => {
    const merged: TenureSpan[] = [];

    for (const span of spans.toSorted((a, b) => a.sinceMs - b.sinceMs)) {
        const last = merged.at(-1);

        if (last !== undefined && span.sinceMs <= last.untilMs) {
            last.untilMs = Math.max(last.untilMs, span.untilMs);
        } else if (span.untilMs > span.sinceMs) {
            merged.push({ ...span });
        }
    }

    return merged;
};

/**
 * The spans an organization held one script name, from its own deployment rows
 * of it. `claimedAt` is the org's current `aliasOwnership` claim, when it holds
 * the alias now: the claim stands from then on, even where the release rows that
 * would show it were pruned and purged (`lunora/retention.ts`).
 */
export const heldSpans = (rows: ReadonlyArray<TenureRow>, claimedAt?: null | number): TenureSpan[] =>
    mergeSpans([...rows.map((row) => rowTenure(row)), ...(claimedAt == null ? [] : [{ sinceMs: claimedAt, untilMs: Number.POSITIVE_INFINITY }])]);

/** Whether two spans share any instant. */
export const spansOverlap = (a: TenureSpan, b: TenureSpan): boolean => a.sinceMs < b.untilMs && b.sinceMs < a.untilMs;

/** `spans` cut to `window`, dropping what falls outside it. */
export const clampSpans = (spans: ReadonlyArray<TenureSpan>, window: TenureSpan): TenureSpan[] =>
    spans.flatMap((span) => {
        const sinceMs = Math.max(span.sinceMs, window.sinceMs);
        const untilMs = Math.min(span.untilMs, window.untilMs);

        return untilMs > sinceMs ? [{ sinceMs, untilMs }] : [];
    });
