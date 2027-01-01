/**
 * The stretch of an ordered read that its answer depends on.
 *
 * A list that came back full ends at its last row, and a page starts after its cursor. A row that lies outside, before a
 * write and after it, was not on the list and does not get onto it. Both ends count as inside: rows that share the order's
 * first values with an end may lie on either side of it, and telling which costs more than one run of the query.
 */
import { encodeIndexKey, KEY_HIGH } from "./index-key-codec";
import { decodeCursor } from "./query-args";
import type { KeyRange } from "./read-write-set";
import type { KeysetStage } from "./reader-keyset";
import type { RowPredicate } from "./reader-where-filter";
import { whereOfFilter } from "./reader-where-filter";
import { comparisonOf } from "./row-filter";
import type { RowMatch } from "./row-match";
import { isNearClock, mayBeToday } from "./row-match";
import type { OrderKey } from "./schema-types";
import { isOperatorObject } from "./where-sql";

/** Where a read starts and ends in its order, by the values of its order keys. An end that is missing is open. */
interface ReadWindow {
    /** What its cursor names. */
    after?: ReadonlyArray<unknown>;
    /** The row that filled it to its limit. */
    last?: ReadonlyArray<unknown>;
    /** What its end cursor names. */
    until?: ReadonlyArray<unknown>;
}

/** The window of a read that started at `cursor` and stopped at `endCursor`, or at `last`, the row that filled it. */
const readWindow = (
    orderKeys: ReadonlyArray<OrderKey>,
    { cursor, endCursor, last }: { cursor?: null | string; endCursor?: null | string; last?: Record<string, unknown> },
): ReadWindow => {
    return {
        ...(cursor ? { after: decodeCursor(cursor) } : {}),
        // SQL reads `id` as the row's own id, whatever a column of that name holds.
        ...(last === undefined ? {} : { last: orderKeys.map(({ field }) => last[field === "id" ? "_id" : field]) }),
        ...(endCursor ? { until: decodeCursor(endCursor) } : {}),
    };
};

/** Whether a bound may be a moment, which the same query would set later by now. Of text and the like, none can be told. */
const mayMove = (bound: unknown): boolean => (typeof bound === "number" ? isNearClock(bound, Date.now()) : bound !== null && typeof bound !== "boolean");

/**
 * Whether the rows `where` admits may become others as time passes: `{ startsAt: { gte: Date.now() } }`. A list filled from it
 * loses rows by itself, and the ones behind its end move up. One up to now gains them, and shows them with the next write.
 */
const mayShift = (where: unknown): boolean =>
    Object.entries(where ?? {}).some(([key, condition]: [string, unknown]) => {
        if (key === "AND" || key === "OR" || key === "NOT") {
            return Array.isArray(condition) ? condition.some((branch) => mayShift(branch)) : mayShift(condition);
        }

        if (isOperatorObject(condition)) {
            return (
                [condition.gt, condition.gte, condition.lt, condition.lte].some((bound) => bound !== undefined && mayMove(bound)) ||
                [condition.eq, condition.ne, condition.in, condition.notIn].flat().some((value) => mayBeToday(value))
            );
        }

        // An object is a condition on a relation, with any other inside.
        return mayBeToday(condition) || (condition !== null && typeof condition === "object" && !(condition instanceof Date));
    });

/** Whether the rows `stage` admits may become others by themselves, see {@link mayShift}. A filter that cannot be read may do anything. */
const mayStageShift = (stage: KeysetStage & { inMemoryFilters: ReadonlyArray<RowPredicate>; pushedWhere?: unknown }): boolean =>
    stage.sqlConditions.some(({ comparator, value }) => comparator !== "=" && mayMove(value)) ||
    mayShift(stage.pushedWhere) ||
    stage.inMemoryFilters.some((filter) => {
        const where = whereOfFilter(filter);

        return where === undefined ? comparisonOf(filter) === undefined : mayShift(where);
    });

/** `range`, the slice of an index a read was staged over, cut to the `window` of it that was read. */
const cutToWindow = (
    range: KeyRange,
    stage: KeysetStage,
    orderKeys: ReadonlyArray<OrderKey>,
    { after, last, until }: ReadWindow,
    serialize: (value: unknown) => unknown,
): KeyRange => {
    // The index orders by the row's own id, and a written row is placed by its column of that name.
    if (stage.indexFields.includes("id")) {
        return range;
    }

    /** The position on the index of an end, which names only the fields the staged range does not pin. */
    const positionOf = (end: ReadonlyArray<unknown> | undefined): string | undefined => {
        if (end === undefined) {
            return undefined;
        }

        const values = new Map(stage.sqlConditions.filter(({ comparator }) => comparator === "=").map(({ field, value }) => [field, value]));

        for (const [index, { field }] of orderKeys.entries()) {
            values.set(field, end[index]);
        }

        return stage.indexFields.every((field) => values.has(field))
            ? encodeIndexKey(stage.indexFields.map((field) => serialize(values.get(field))))
            : undefined;
    };
    const [first, final] = stage.order === "desc" ? [last ?? until, after] : [after, last ?? until];
    const from = positionOf(first);
    const to = positionOf(final);
    const lo = from !== undefined && from > range.lo ? from : range.lo;
    const hi = to !== undefined && to + KEY_HIGH < range.hi ? to + KEY_HIGH : range.hi;

    return lo < hi ? { ...range, hi, lo } : range;
};

/**
 * What a row in the window must hold, for a read no index slice describes: a first order key on the right side of each end.
 * Only numbers are ordered alike by SQLite and JavaScript.
 */
const windowMatch = (orderKeys: ReadonlyArray<OrderKey>, { after, last, until }: ReadWindow): RowMatch => {
    const [key] = orderKeys;

    if (key === undefined) {
        return [];
    }

    const { direction, field, nulls } = key;
    const isDescending = direction === "desc";
    // SQLite sorts a missing value below every other.
    const sortsMissingFirst = nulls === undefined ? !isDescending : nulls === "first";
    const ends = [
        { end: after, hasMissing: !sortsMissingFirst, operator: isDescending ? ("lte" as const) : ("gte" as const) },
        { end: last ?? until, hasMissing: sortsMissingFirst, operator: isDescending ? ("gte" as const) : ("lte" as const) },
    ];

    return ends.flatMap(({ end, hasMissing, operator }): RowMatch => {
        const bound = end?.[0];

        if (typeof bound !== "number" || Math.abs(bound) > Number.MAX_SAFE_INTEGER) {
            return [];
        }

        // Even where the schema requires the column: a row may be older than that.
        return hasMissing ? [{ anyOf: [[{ bound, field, operator }], [{ field, isNull: true }]] }] : [{ bound, field, operator }];
    });
};

export type { ReadWindow };
export { cutToWindow, mayShift, mayStageShift, readWindow, windowMatch };
