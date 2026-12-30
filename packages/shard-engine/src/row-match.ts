/**
 * Which rows a predicate can never admit, judged from a written row in memory.
 *
 * A live `findMany({ where: { assignee: "ada" } })` depends only on Ada's rows. A write to a row that is not hers, neither
 * before it nor after, cannot change the result, and comparing one value is far cheaper than running the query again.
 *
 * This is NOT a second evaluator of `where`. It takes the equalities every admitted row has to satisfy and ignores the rest
 * of the predicate, so it can only ever answer "impossible" or "possible". Anything it cannot compare exactly as SQLite does
 * is "possible", which costs one re-run; a wrong "impossible" would leave a subscriber on stale rows.
 */
import type { ValidatorLike } from "./schema-types";
import type { WhereInput } from "./where-types";

type Scalar = boolean | number | string;

/** The values a row must hold one of, per column, to be read at all. */
type RowMatch = ReadonlyArray<{ field: string; values: ReadonlyArray<Scalar> }>;

/** Longest `in` list worth comparing per written row. */
const MAX_MATCH_VALUES = 100;

/** Column kinds stored as the same scalar the document holds. A date, bigint, decimal or bytes column is stored as a projection of it. */
const PLAIN_KINDS: ReadonlySet<string> = new Set(["boolean", "id", "number", "string"]);

const isPlainColumn = (validator: ValidatorLike | undefined): boolean => {
    if (validator?.kind === "optional") {
        return isPlainColumn(validator._meta?.inner);
    }

    if (validator?.kind === "union") {
        return validator._meta?.members?.every((member) => member.kind === "null" || isPlainColumn(member)) === true;
    }

    if (validator?.kind === "literal") {
        return ["boolean", "number", "string"].includes(typeof validator._meta?.value);
    }

    return validator?.kind !== undefined && PLAIN_KINDS.has(validator.kind);
};

/**
 * Whether SQLite and JavaScript agree on what equals `value`. Text with a NUL or a lone surrogate changes on its way through
 * JSON, and a number that is no safe integer goes through SQLite's own decimal parser.
 */
const comparesExactly = (value: unknown): value is Scalar =>
    typeof value === "boolean" ||
    Number.isSafeInteger(value) ||
    (typeof value === "string" && value.isWellFormed() && !value.includes("\0") && !value.includes("\uFFFD"));

/** The values one column's condition admits, or `undefined` when it is no equality that can be compared. */
const admittedValues = (condition: unknown): ReadonlyArray<Scalar> | undefined => {
    if (comparesExactly(condition)) {
        return [condition];
    }

    if (condition === null || typeof condition !== "object") {
        return undefined;
    }

    const { eq, in: list } = condition as { eq?: unknown; in?: unknown };

    if (comparesExactly(eq)) {
        return [eq];
    }

    return Array.isArray(list) && list.length <= MAX_MATCH_VALUES && list.every((item) => comparesExactly(item)) ? list : undefined;
};

/** The equalities every row that all of `predicates` admit has to satisfy. Empty when none can be named. */
const requiredMatch = (shape: Readonly<Record<string, ValidatorLike>>, predicates: ReadonlyArray<WhereInput | undefined>): RowMatch =>
    predicates.flatMap((predicate) =>
        Object.entries(predicate ?? {}).flatMap(([key, condition]) => {
            if (key === "AND") {
                return Array.isArray(condition) ? requiredMatch(shape, condition as WhereInput[]) : [];
            }

            const values = Object.hasOwn(shape, key) && isPlainColumn(shape[key]) ? admittedValues(condition) : undefined;

            return values === undefined ? [] : [{ field: key, values }];
        }),
    );

/** Whether `row` may satisfy `match`. `false` only when one of its values rules it out. */
const couldMatch = (row: Record<string, unknown>, match: RowMatch): boolean =>
    match.every(({ field, values }) => {
        const held = row[field];

        // `null` equals nothing. A field the row does not carry may be one its stored form still has under an older name.
        if (held === null) {
            return false;
        }

        return !comparesExactly(held) || values.some((value) => typeof value !== typeof held || value === held);
    });

export { couldMatch, requiredMatch };
export type { RowMatch };
