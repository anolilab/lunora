/**
 * Which rows a predicate can never admit, judged from a written row in memory.
 *
 * A live `findMany({ where: { assignee: "ada" } })` depends only on Ada's rows. A write to a row that is not hers, neither
 * before it nor after, cannot change the result, and comparing one value is far cheaper than running the query again.
 *
 * This is NOT a second evaluator of `where`. It takes the conditions it can test exactly and ignores the rest of the
 * predicate, so it can only ever answer "impossible" or "possible". Anything it cannot compare exactly as SQLite does
 * is "possible", which costs one re-run; a wrong "impossible" would leave a subscriber on stale rows.
 */
import { effectiveKind } from "../../../shared/effective-kind";
import { mergeWhere } from "./aggregates";
import { operandTypeOf, topLevelConjuncts } from "./reader-where-filter";
import type { ValidatorLike } from "./schema-types";
import { isOperatorObject } from "./where-sql";
import type { WhereInput } from "./where-types";

type Scalar = boolean | number | string;

type RangeOperator = "gt" | "gte" | "lt" | "lte";

/** One condition a row must satisfy to be read at all. */
type RowCondition =
    | { anyOf: ReadonlyArray<RowMatch> }
    | { asOf?: number; bound: number; field: string; operator: RangeOperator }
    | { excluded: ReadonlyArray<Scalar>; field: string }
    | { field: string; isNull: boolean }
    | { field: string; values: ReadonlyArray<Scalar> };

/** What a row must satisfy, all of it, to be read at all. Empty when any row might be. */
type RowMatch = ReadonlyArray<RowCondition>;

/** Longest `in` or `notIn` list, and widest `OR`, worth comparing per written row. */
const MAX_MATCH_VALUES = 100;

const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000;

/** How long a handler may take from reading the clock to reading rows by it. */
const CLOCK_SLACK_MS = 60_000;

/**
 * Whether `bound` may have been taken from the clock, in milliseconds or seconds: `{ publishAt: { lte: Date.now() } }`. By
 * the time a row is written the same query would ask with a later one.
 */
const isNearClock = (bound: number, now: number): boolean => Math.abs(bound - now) < TEN_YEARS_MS || Math.abs(bound * 1000 - now) < TEN_YEARS_MS;

/** `bound` as a query run now would have it, had it taken it from the clock at `asOf`. */
const movedWithClock = (bound: number, asOf: number): number => {
    const elapsed = Math.max(0, Date.now() - asOf) + CLOCK_SLACK_MS;

    return bound + (Math.abs(bound - asOf) < TEN_YEARS_MS ? elapsed : elapsed / 1000);
};

const RANGE_OPERATORS: ReadonlyArray<RangeOperator> = ["gt", "gte", "lt", "lte"];

/** Whether each value a union column can hold is stored as itself, or is `null`. `operandTypeOf` answers for a column of one type. */
const isPlainUnion = (validator: ValidatorLike | undefined): boolean => {
    const union = validator?.kind === "optional" ? validator._meta?.inner : validator;

    return (
        union?.kind === "union" &&
        union._meta?.members?.every((member) => ["boolean", "id", "null", "number", "string"].includes(effectiveKind(member) ?? "")) === true
    );
};

/**
 * Whether SQLite and JavaScript agree on what equals `value`. Text with a NUL or a lone surrogate changes on its way through
 * JSON, and a number that is no safe integer goes through SQLite's own decimal parser.
 */
const comparesExactly = (value: unknown): value is Scalar =>
    typeof value === "boolean" ||
    Number.isSafeInteger(value) ||
    (typeof value === "string" && value.isWellFormed() && !value.includes("\0") && !value.includes("\uFFFD"));

const isComparableList = (list: unknown): list is Scalar[] =>
    Array.isArray(list) && list.length <= MAX_MATCH_VALUES && list.every((item) => comparesExactly(item));

/** What an equality with `value` requires of a row. SQL reads one with `null` as a null check. */
const equalTo = (field: string, value: unknown): RowMatch => {
    if (value === null) {
        return [{ field, isNull: true }];
    }

    return comparesExactly(value) ? [{ field, values: [value] }] : [];
};

const differentFrom = (field: string, value: unknown): RowMatch => {
    if (value === null) {
        return [{ field, isNull: false }];
    }

    return comparesExactly(value) ? [{ excluded: [value], field }] : [];
};

/** What one column's condition requires of a row, as far as it can be tested. `isNumber`: the column holds numbers and nothing else. */
const conditionsOf = (field: string, condition: unknown, isNumber: boolean): RowMatch => {
    // An object with any other key is a value to SQL, and equals text that spells it out.
    if (!isOperatorObject(condition)) {
        return equalTo(field, condition);
    }

    const { eq, in: list, isNull, ne, notIn } = condition;

    return [
        ...(eq === undefined ? [] : equalTo(field, eq)),
        ...(ne === undefined ? [] : differentFrom(field, ne)),
        ...(isComparableList(list) ? [{ field, values: list }] : []),
        ...(isComparableList(notIn) && notIn.length > 0 ? [{ excluded: notIn, field }] : []),
        ...(typeof isNull === "boolean" ? [{ field, isNull }] : []),
        // Between other types SQLite and JavaScript order differently.
        ...RANGE_OPERATORS.flatMap((operator) => {
            const bound = condition[operator];

            if (!isNumber || typeof bound !== "number" || !Number.isSafeInteger(bound)) {
                return [];
            }

            const now = Date.now();
            // A later lower bound only lets fewer rows in, so the one the query had stays right.
            const moves = (operator === "lt" || operator === "lte") && isNearClock(bound, now);

            return [{ ...(moves ? { asOf: now } : {}), bound, field, operator }];
        }),
    ];
};

/** What an `OR` requires, when each of its branches requires something: one that any row might satisfy lets every row in. */
const anyOf = (branches: unknown, shape: Readonly<Record<string, ValidatorLike>>): RowMatch => {
    if (!Array.isArray(branches) || branches.length > MAX_MATCH_VALUES) {
        return [];
    }

    // SQL reads an absent branch as `{}`. `Array.from`, because `map` would pass over a hole and leave a match no row satisfies.
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- an `OR` branch is a whole predicate again
    const matches = Array.from(branches, (branch) => matchOf((branch ?? {}) as WhereInput, shape));

    return matches.every((match) => match.length > 0) ? [{ anyOf: matches }] : [];
};

const matchOf = (where: WhereInput, shape: Readonly<Record<string, ValidatorLike>>): RowMatch =>
    topLevelConjuncts(where).flatMap((conjunct) =>
        Object.entries(conjunct).flatMap(([field, condition]): RowMatch => {
            // `NOT` and `OR` group conditions, whatever a column of that name holds.
            if (field === "OR") {
                return anyOf(condition, shape);
            }

            if (field === "NOT") {
                return [];
            }

            // SQL reads `id` as the row's own id, whatever a column of that name holds.
            const type = operandTypeOf(field, shape);
            const isPlain = type !== undefined || (field !== "id" && Object.hasOwn(shape, field) && isPlainUnion(shape[field]));

            return isPlain ? conditionsOf(field, condition, type === "number") : [];
        }),
    );

/** What every row that both predicates admit has to satisfy. Empty when nothing can be named. */
const requiredMatch = (shape: Readonly<Record<string, ValidatorLike>>, baseWhere: undefined | WhereInput, where: undefined | WhereInput): RowMatch =>
    matchOf(mergeWhere(baseWhere, where) ?? {}, shape);

const copyCondition = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        return value.map((member) => copyCondition(member));
    }

    const prototype: unknown = value !== null && typeof value === "object" ? Object.getPrototypeOf(value) : undefined;

    if (prototype !== null && prototype !== Object.prototype) {
        return value;
    }

    // Spread first, so that symbol keys and a key named `__proto__` are carried over as they are.
    const copy: Record<string, unknown> = { ...(value as Record<string, unknown>) };

    for (const key of Object.keys(copy)) {
        copy[key] = copyCondition(copy[key]);
    }

    return copy;
};

/**
 * `options` with predicates of its own. They are the handler's objects, and a read uses them again after it has awaited
 * something: one changed in between, or after the read, would leave it depending on other rows than it returned.
 */
const withOwnPredicates = <T extends { baseWhere?: WhereInput; where?: WhereInput }>(options: T): T => {
    return {
        ...options,
        ...(options.baseWhere === undefined ? {} : { baseWhere: copyCondition(options.baseWhere) }),
        ...(options.where === undefined ? {} : { where: copyCondition(options.where) }),
    };
};

const isInRange = (held: number, operator: RangeOperator, bound: number): boolean => {
    switch (operator) {
        case "gt": {
            return held > bound;
        }
        case "gte": {
            return held >= bound;
        }
        case "lt": {
            return held < bound;
        }
        default: {
            return held <= bound;
        }
    }
};

const couldSatisfy = (row: Record<string, unknown>, condition: RowCondition): boolean => {
    if ("anyOf" in condition) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- a branch is a whole match again
        return condition.anyOf.some((match) => couldMatch(row, match));
    }

    const held = row[condition.field];

    // The row's own columns are never empty: an image without one just does not show it.
    if (held === undefined && condition.field.startsWith("_")) {
        return true;
    }

    // SQL reads a field the row does not have as `null`, and to it a comparison with `null` is never true.
    if (held === null || held === undefined) {
        return "isNull" in condition && condition.isNull;
    }

    if (!comparesExactly(held)) {
        return true;
    }

    if ("isNull" in condition) {
        return !condition.isNull;
    }

    if ("values" in condition) {
        return condition.values.some((value) => typeof value !== typeof held || value === held);
    }

    if ("excluded" in condition) {
        return !condition.excluded.includes(held);
    }

    const { asOf, bound, operator } = condition;

    return typeof held !== "number" || isInRange(held, operator, asOf === undefined ? bound : movedWithClock(bound, asOf));
};

/** Whether `row` may satisfy `match`. `false` only when one of its values rules it out. */
const couldMatch = (row: Record<string, unknown>, match: RowMatch): boolean => match.every((condition) => couldSatisfy(row, condition));

export { couldMatch, requiredMatch, withOwnPredicates };
export type { RowMatch };
