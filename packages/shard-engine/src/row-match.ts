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
import { effectiveKind } from "../../../shared/effective-kind";
import { mergeWhere } from "./aggregates";
import { operandTypeOf, topLevelConjuncts } from "./reader-where-filter";
import type { ValidatorLike } from "./schema-types";
import { isOperatorObject } from "./where-sql";
import type { WhereInput } from "./where-types";

type Scalar = boolean | number | string;

/** The values a row must hold one of, per column, to be read at all. */
type RowMatch = ReadonlyArray<{ field: string; values: ReadonlyArray<Scalar> }>;

/** Longest `in` list worth comparing per written row. */
const MAX_MATCH_VALUES = 100;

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

/** The values one column's condition admits, or `undefined` when it is no equality that can be compared. */
const admittedValues = (condition: unknown): ReadonlyArray<Scalar> | undefined => {
    if (comparesExactly(condition)) {
        return [condition];
    }

    // An object with any other key is a value to SQL, and equals text that spells it out.
    if (!isOperatorObject(condition)) {
        return undefined;
    }

    const { eq, in: list } = condition;

    if (comparesExactly(eq)) {
        return [eq];
    }

    return Array.isArray(list) && list.length <= MAX_MATCH_VALUES && list.every((item) => comparesExactly(item)) ? list : undefined;
};

/** The equalities every row that both predicates admit has to satisfy. Empty when none can be named. */
const requiredMatch = (shape: Readonly<Record<string, ValidatorLike>>, baseWhere: undefined | WhereInput, where: undefined | WhereInput): RowMatch =>
    topLevelConjuncts(mergeWhere(baseWhere, where) ?? {}).flatMap((conjunct) =>
        Object.entries(conjunct).flatMap(([field, condition]) => {
            // `NOT` and `OR` group conditions, whatever a column of that name holds.
            if (field === "NOT" || field === "OR") {
                return [];
            }

            // SQL reads `id` as the row's own id, whatever a column of that name holds.
            const isPlain = operandTypeOf(field, shape) !== undefined || (field !== "id" && Object.hasOwn(shape, field) && isPlainUnion(shape[field]));
            const values = isPlain ? admittedValues(condition) : undefined;

            return values === undefined ? [] : [{ field, values }];
        }),
    );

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

export { couldMatch, requiredMatch, withOwnPredicates };
export type { RowMatch };
