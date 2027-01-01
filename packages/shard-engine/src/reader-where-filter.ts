/**
 * A `.filter()` predicate that also says, as a `where` tree, which rows it keeps.
 *
 * The RLS middleware (`@lunora/server`) guards the fluent reader with
 * `reader.filter(whereFilter(policy, (row) => matchesWhere(row, policy)))`. Any
 * reader can run that as the plain predicate it is. The shard reader and the
 * `.global()` search reader (`@lunora/sql-store`) additionally AND the `where`
 * into their SQL when {@link isPushableWhere} proves
 * SQL keeps exactly the rows the predicate keeps — and still runs the predicate
 * over every row it returns. So the tag can only ever make a read smaller and
 * cheaper: a predicate is never skipped, and a tag the reader cannot prove exact
 * is ignored, leaving an ordinary in-memory filter.
 */
import { effectiveKind } from "../../../shared/effective-kind";
import { isRelationPredicate } from "../../../shared/relation-operators";
import type { ValidatorLike } from "./schema-types";
import type { WhereInput } from "./where-types";

/** Registered, so a second copy of this module (another bundle) reads the same tag. */
const WHERE_FILTER: unique symbol = Symbol.for("lunora.reader.whereFilter") as never;

type RowPredicate = (document: Record<string, unknown>) => boolean;

/** A predicate carrying the `where` it implements. */
type WhereFilter = RowPredicate & { readonly [WHERE_FILTER]: WhereInput };

/**
 * Tag `predicate` with the `where` it implements, for a reader that can push it
 * into SQL. `predicate` must keep a row only if `where` does.
 * @returns a new function; `predicate` itself is not mutated
 */
const whereFilter = (where: WhereInput, predicate: RowPredicate): WhereFilter =>
    Object.assign((document: Record<string, unknown>) => predicate(document), { [WHERE_FILTER]: where });

/** Registered like {@link WHERE_FILTER}: a tag a reader may only use to narrow its read, never to replace the predicate. */
const WHERE_PREFILTER: unique symbol = Symbol.for("lunora.reader.wherePrefilter") as never;

/** A predicate that keeps a row only if its `where` does — the converse need not hold. */
type WherePrefilter = RowPredicate & { readonly [WHERE_PREFILTER]: WhereInput };

/**
 * Tag `predicate` with a `where` that every row it keeps satisfies, without the predicate keeping
 * every row the `where` does (it also checks something SQL cannot, or something that must not reach
 * SQL). A reader may push the exact conjuncts of that `where` as a pre-filter, because dropping
 * conjuncts only widens what SQL keeps, and the predicate still decides every row it returns.
 * @returns a new function; `predicate` itself is not mutated
 */
const wherePrefilter = (where: WhereInput, predicate: RowPredicate): WherePrefilter =>
    Object.assign((document: Record<string, unknown>) => predicate(document), { [WHERE_PREFILTER]: where });

/** The `where` a {@link whereFilter} carries, or `undefined` for an untagged predicate. */
const whereOfFilter = (predicate: RowPredicate): undefined | WhereInput => (predicate as Partial<WhereFilter>)[WHERE_FILTER];

/** Operators whose SQL answer matches the JS matcher's once the operand has the column's type. */
const PUSHABLE_OPERATORS: ReadonlySet<string> = new Set(["eq", "in", "isNull", "ne", "notIn"]);

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

/**
 * The JS type a column's cells have, when SQL stores and compares them as that
 * same type: text for strings and ids, a number, or a boolean (stored as JSON
 * `true`/`false`, read back as `1`/`0`, and bound as `1`/`0`). Anything else —
 * `bigint` and bytes (stored as order-preserving keys), unions, `any`, objects,
 * arrays, dates — has no single answer, so it is not pushed.
 */
const operandTypeOf = (field: string, shape: Readonly<Record<string, ValidatorLike>>): "boolean" | "number" | "string" | undefined => {
    if (field === "_id") {
        return "string";
    }

    if (field === "_creationTime") {
        return "number";
    }

    // `id` is the row-id column to SQL but an ordinary (absent) key to the JS matcher.
    const validator = field === "id" || !Object.hasOwn(shape, field) ? undefined : shape[field];

    switch (validator === undefined ? undefined : effectiveKind(validator)) {
        case "boolean": {
            return "boolean";
        }
        case "id":
        case "string": {
            return "string";
        }
        case "number": {
            return "number";
        }
        default: {
            return undefined;
        }
    }
};

const hasType = (value: unknown, type: "boolean" | "number" | "string"): boolean =>
    value === null || (type === "number" ? typeof value === "number" && Number.isFinite(value) : typeof value === type);

/**
 * Does SQL keep EXACTLY the rows the JS matcher keeps for `where` on a table of
 * this `shape`?
 *
 * Yes for equality-family comparisons (`eq` / `ne` / `in` / `notIn` / `isNull`,
 * and the `{ field: value }` shorthand) of a string, id, number or boolean column
 * against an operand of that same type or `null`, combined with `AND` / `OR` —
 * empty groups included: `{}` / `{ AND: [] }` are TRUE and `{ OR: [] }` FALSE in
 * both evaluators, and an `OR` holding a TRUE branch is TRUE. Their NULL
 * behaviour is pinned against SQLite in `@lunora/server`'s
 * `rls-null-semantics.test.ts`, the empty shapes in `rls-empty-shapes.test.ts`.
 *
 * No for everything else, which then filters in memory only:
 * - ordered comparisons (`lt` / `gt` / …) — JS coerces across types
 * (`"3" < 5`, `5n < 10`), SQLite orders by storage class;
 * - `contains` — SQL folds case, JS does not;
 * - `NOT`, relation predicates, a malformed (non-array) group, an empty operator bag;
 * - an operand whose type is not the column's, or a column with no single type;
 * - a string or id comparison when `exactText` is `false`: an engine whose text
 * equality may fold case or trailing spaces (MySQL under a `_ci` / PAD SPACE
 * collation) would both keep rows the matcher drops and drop rows it keeps.
 *
 * "Exactly" matters in both directions. SQL dropping a row the matcher keeps
 * hides it; SQL keeping extra rows lets a `LIMIT n` fill with rows the matcher
 * then discards, so a bounded read comes back short.
 */
const isPushableWhere = (where: WhereInput, shape: Readonly<Record<string, ValidatorLike>>, exactText = true): boolean =>
    Object.entries(where).every(([key, value]) => {
        if (key === "AND" || key === "OR") {
            return Array.isArray(value) && value.every((branch) => isPlainRecord(branch) && isPushableWhere(branch as WhereInput, shape, exactText));
        }

        if (key === "NOT" || isRelationPredicate(value)) {
            return false;
        }

        const type = operandTypeOf(key, shape);

        if (type === undefined || (type === "string" && !exactText)) {
            return false;
        }

        if (!isPlainRecord(value)) {
            return hasType(value, type);
        }

        const operators = Object.entries(value);

        return (
            operators.length > 0 &&
            operators.every(([operator, operand]) => {
                if (!PUSHABLE_OPERATORS.has(operator)) {
                    return false;
                }

                if (operator === "isNull") {
                    return typeof operand === "boolean";
                }

                return operator === "in" || operator === "notIn"
                    ? Array.isArray(operand) && operand.every((item) => hasType(item, type))
                    : hasType(operand, type);
            })
        );
    });

/**
 * The conjuncts every row of `where` must satisfy: its implicit keys and the members of a top-level
 * `AND` array (nested ones too), each as a `where` of its own. An `OR` or `NOT` is one conjunct as a
 * whole, never split. A malformed `AND` contributes none, which only widens.
 */
const topLevelConjuncts = (where: WhereInput): WhereInput[] =>
    Object.entries(where).flatMap(([key, value]): WhereInput[] => {
        if (key !== "AND") {
            return [{ [key]: value }];
        }

        return Array.isArray(value) ? value.flatMap((member) => (isPlainRecord(member) ? topLevelConjuncts(member as WhereInput) : [])) : [];
    });

/** What a reader may push into SQL for one `.filter()` predicate. */
type WherePushdown = {
    /** True when SQL keeps exactly the rows the predicate keeps; false when it only keeps a superset. */
    readonly exact: boolean;
    readonly where: WhereInput;
};

/**
 * The part of a tagged predicate's `where` a reader can push, or `undefined` when none of it can.
 *
 * A wholly pushable {@link whereFilter} is pushed whole and exact. Otherwise the conjuncts that
 * {@link isPushableWhere} proves exact are pushed as a pre-filter: SQL then keeps a superset of what
 * the predicate keeps, so it can never hide a row the predicate keeps, and a bounded read must still
 * treat the predicate as selective.
 */
const planWherePushdown = (predicate: RowPredicate, shape: Readonly<Record<string, ValidatorLike>>, exactText = true): undefined | WherePushdown => {
    const exact = whereOfFilter(predicate);

    if (exact !== undefined && isPushableWhere(exact, shape, exactText)) {
        return { exact: true, where: exact };
    }

    const source = exact ?? (predicate as Partial<WherePrefilter>)[WHERE_PREFILTER];

    if (source === undefined) {
        return undefined;
    }

    const pushable = topLevelConjuncts(source).filter((conjunct) => isPushableWhere(conjunct, shape, exactText));

    return pushable.length === 0 ? undefined : { exact: false, where: { AND: pushable } };
};

export type { RowPredicate, WhereFilter, WherePrefilter, WherePushdown };
export { isPushableWhere, operandTypeOf, planWherePushdown, topLevelConjuncts, whereFilter, whereOfFilter, wherePrefilter };
