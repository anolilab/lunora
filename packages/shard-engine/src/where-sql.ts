/**
 * The drizzle-emitting `WHERE` compiler — **the** single compiler both ORM cores
 * use (`@lunora/sql-store`'s global store and `@lunora/do`'s JSON-blob store).
 *
 * It walks the structural {@link WhereInput} tree (equality shorthand, the binary
 * comparators, `in`/`notIn`, `contains`, `isNull`, `AND`/`OR`/`NOT`, and the
 * empty-group sentinels) and produces a composable drizzle {@link SQL} so the
 * engine's dialect renders quoting and placeholders — no hand-rolled `?`/`"…"`
 * strings. Bound values are always interpolated (never concatenated), so it is
 * injection-safe by construction.
 *
 * The DO's relation push-down is handled here too: a {@link RELATION_EXISTS_KEY} marker
 * node is delegated to the optional {@link WhereSqlStrategy.relationExists} hook,
 * which compiles it into a correlated `[NOT] EXISTS (...)`. The global column
 * path resolves relations to flat clauses upstream and omits the hook.
 */
import { LunoraError } from "@lunora/errors";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";

import type { RangeOperandType } from "../../../shared/json-field-path";
import { isFieldPath, rangeOperandType } from "../../../shared/json-field-path";
import { isJsonSafe, isLargeDouble } from "./drizzle";
import { WORKERD_SQLITE_LIMITS } from "./sql-engine";
import type { WhereFragments } from "./where-fragments";
import { drizzleFragments } from "./where-fragments";
import type { FieldOperators, WhereInput } from "./where-types";
import { FORGED_RELATION_EXISTS_FIELD, RELATION_EXISTS_KEY, SEEK_RANGE } from "./where-types";

/** Maps a logical field name to its dialect SQL reference (already a drizzle `SQL`). */
type FieldRefSql<T> = (field: string) => T;

/**
 * Maps a JS value to its bound storage form (boolean → 1/0, etc.).
 *
 * `field` is the column the value is being compared against, because on a
 * column-per-field store the storage form is not a pure function of the value:
 * a number written to a `v.any()`/`v.union()`/`v.from()` column is stored in a
 * self-describing marked form (that column is TEXT on every engine, which would
 * otherwise coerce `42` to `"42.0"` with no type left to reverse it with). A
 * kind-blind binding then bound a bare `42` against a marked column and matched
 * nothing — every `where` and every keyset cursor over such a column. The
 * document-blob stores ignore the argument; their storage form IS value-only.
 */
type SerializeValue = (value: unknown, field: string) => unknown;

interface WhereSqlStrategy<T = SQL> {
    /**
     * Dialect substring test, given the field reference and the bound search
     * term. Absent ⇒ SQLite's `instr(lower(ref), lower(term)) > 0`.
     *
     * A position function rather than `LIKE '%…%'` on purpose: Workerd caps
     * `SQLITE_LIMIT_LIKE_PATTERN_LENGTH` at 50 bytes, so a `contains` on a term
     * longer than ~48 characters is a runtime error ("LIKE or GLOB pattern too
     * complex") on Durable Objects and D1 alike. It also needs no wildcard
     * escaping, which removes the pathological-pattern scan a raw term invited.
     *
     * Each dialect's expression must fold case the way that dialect's `LIKE`
     * does, since that is the behaviour callers already have: SQLite's `LIKE` is
     * ASCII-case-insensitive (so `lower()` on both sides), MySQL's follows the
     * column collation (`LOCATE`, case-insensitive by default), Postgres' is
     * case-sensitive (`strpos`).
     */
    containsExpr?: (reference: T, term: T) => T;

    fieldRef: FieldRefSql<T>;

    /**
     * Dialect `IN` / `NOT IN` rendering over an already-serialized value list.
     * Absent ⇒ SQLite's bounded `sqliteInList`, which switches a wide list to a
     * single `json_each` parameter.
     *
     * Defaulted to the bounded form rather than to a literal `IN (?, ?, …)` for
     * the same reason the substring hook above is: Workerd and D1 cap a statement at
     * 100 bound parameters, and a wide `in` (or the relation semijoin, good for
     * 5,000 join keys) blows straight through it. A strategy that forgets to
     * opt in would fail with a runtime `SQLITE_ERROR` that no test catches,
     * whereas a non-SQLite dialect that forgets to override fails loudly and
     * immediately — Postgres and MySQL have no `json_each`.
     *
     * `budget` is how many placeholders THIS list may spend — the compiler
     * divides {@link WHERE_LIST_PARAM_BUDGET} by the number of lists in the
     * tree, so several `in` filters in one `where` cannot add up past the cap
     * the way a fixed per-list threshold lets them.
     */
    inList?: (reference: T, items: ReadonlyArray<unknown>, negated: boolean, budget?: number) => T;

    /**
     * The test that the leaf at path `field` is a JSON value of `type`. A range (`gt`/`gte`/`lt`/`lte`) over a path
     * is ANDed with it, so `gt: 5` matches the number leaves above 5 and nothing else on every engine; each engine
     * orders values of different types differently (SQLite puts every text above every number, Postgres and MySQL
     * put them the other way round), so an unbracketed range would answer differently per backend. Required, so a new
     * strategy cannot quietly leave ranges unbracketed. A cursor seek opts out (see {@link SEEK_RANGE}).
     */
    rangeTypeGuard: (field: string, type: RangeOperandType) => T;

    /**
     * SQLite only: how to read the leaf at `field` as a REAL, used when an operand is a whole number past 2^53. The
     * document text and a bound parameter otherwise reach SQLite as an INTEGER and a REAL, which it compares
     * exactly, so the same double would miss `eq` / `in` and slip through every negation. Leave it unset where the
     * field can never read back as an INTEGER (a REAL-affinity column): the wrap would only defeat its index.
     * Operands outside that range keep their plain SQL, so ordinary queries still use their indexes.
     */
    realReference?: (reference: T, field: string) => T;

    /**
     * Optional correlated-EXISTS push-down hook: compiles a {@link RELATION_EXISTS_KEY}
     * marker node into a `[NOT] EXISTS (SELECT 1 FROM … WHERE …)` predicate. The DO
     * JSON-blob path supplies it (relation predicates push down to a subquery);
     * the global column path resolves relations to flat clauses upstream and omits it.
     *
     * `request` is deliberately `unknown` — the marker payload is **opaque to this
     * storage-blind compiler**. The marker shape (`RelationExistsMarker`) is a DO
     * concept; typing it here would couple the shared compiler to a single store.
     * The supplier casts it at its own boundary (where it owns the type).
     */
    relationExists?: (request: unknown) => T;
    serialize: SerializeValue;
}

/** Placeholder budget for an `in` list when the tree holds only one — the whole statement's share. */
const IN_LIST_DEFAULT_BUDGET = WORKERD_SQLITE_LIMITS.boundParams / 2;

/** How a malformed operand reads in an error message: `null` and arrays by name, the rest by `typeof`. */
const describeOperand = (value: unknown): string => {
    if (value === null) {
        return "null";
    }

    return Array.isArray(value) ? "an array" : typeof value;
};

const OPERATOR_KEYS = ["eq", "ne", "lt", "lte", "gt", "gte", "in", "notIn", "isNull", "contains"] as const;
const OPERATOR_KEY_SET = new Set<string>(OPERATOR_KEYS);
const RANGE_OPERATOR_KEYS: ReadonlySet<string> = new Set(["gt", "gte", "lt", "lte"]);
const BINARY_COMPARATORS: Record<string, string> = { eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=", ne: "<>" };

/** A plain object whose every own key is a known operator is an operator object; anything else is an equality literal. */
const isOperatorObject = (value: unknown): value is FieldOperators => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return false;
    }

    const keys = Object.keys(value);

    return keys.length > 0 && keys.every((key) => OPERATOR_KEY_SET.has(key));
};

/**
 * Render a `contains` substring match, binding the term (never interpolating
 * raw). The term needs no wildcard escaping: a position function takes it
 * literally, so a client-supplied `%` or `a%b%c%…` is just text rather than a
 * live pattern.
 */
const compileContains = <T>(field: string, reference: T, value: unknown, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T => {
    const term = fragments.value(strategy.serialize(value, field));

    return strategy.containsExpr ? strategy.containsExpr(reference, term) : fragments.contains(reference, term);
};

/**
 * Restrict a range over a path to the leaves of its operand's own type. An operand that is none of number, string or
 * boolean (a Date, a bigint, an object) has no leaf to match, so the range matches nothing — the same answer the
 * in-memory evaluator gives. Under `NOT` that is every row with a typed leaf, where a NULL operand would match none.
 */
const bracketRange = <T>(field: string, comparison: T, operand: unknown, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T => {
    const type = rangeOperandType(operand);

    return type === undefined ? fragments.constant(false) : fragments.connect(comparison, strategy.rangeTypeGuard(field, type), "AND");
};

/** The field read as a REAL when `strategy` asks for it and one of the bound `operands` is a large double. */
const comparableReference = <T>(field: string, reference: T, operands: ReadonlyArray<unknown>, strategy: WhereSqlStrategy<T>): T =>
    strategy.realReference !== undefined && operands.some((operand) => isLargeDouble(operand)) ? strategy.realReference(reference, field) : reference;

/**
 * SQL NULL is `null` here and ONLY `null`.
 *
 * `undefined` is deliberately not folded into it. A JS absence in a predicate is
 * a mistake — a dropped variable, a typo'd destructure, an RLS policy that built
 * `{ ownerId: undefined }` — and folding it would turn that into `ownerId IS
 * NULL`, quietly matching every ownerless row instead of failing. It binds a
 * placeholder the driver rejects, so the mistake surfaces where it was made.
 *
 * The keyset cursor is the one place a legitimately absent value exists;
 * `encodeCursor` collapses it to `null` at the source so this shared compiler
 * needs no `undefined` awareness at all.
 */
const compileComparator = <T>(
    field: string,
    reference: T,
    operator: string,
    comparator: string,
    value: unknown,
    strategy: WhereSqlStrategy<T>,
    fragments: WhereFragments<T>,
    seek: boolean,
): T => {
    // user's `where: { col: { eq: undefined } }` still fails loudly at the driver instead of quietly matching every null row.
    if (value === null) {
        // `= NULL` / `<> NULL` never match, so THOSE two map to IS [NOT] NULL.
        if (operator === "eq" || operator === "ne") {
            return fragments.nullCheck(reference, operator === "ne");
        }

        // Every other comparator is UNKNOWN against NULL — `x > NULL` matches
        // nothing — and that is what this emits. It used to fold the range
        // comparators into `IS NULL` too, which is not a weaker answer but the
        // OPPOSITE one: `col > NULL` matched every null row instead of none. A
        // keyset seek over a nullable ordered column (`buildSeekWhere` emits
        // `{ gt: <cursor value> }`, and a nullable column puts `null` there) then
        // produced a page-2 predicate subsumed by its own first disjunct, so page
        // 2 repeated page 1 forever and every non-null row was unreachable.
        return fragments.constant(false);
    }

    const bound = strategy.serialize(value, field);
    const comparison = fragments.binary(comparableReference(field, reference, [bound], strategy), comparator, bound);

    return !seek && RANGE_OPERATOR_KEYS.has(operator) && isFieldPath(field) ? bracketRange(field, comparison, value, strategy, fragments) : comparison;
};

/**
 * Compile `in` / `notIn`, refusing anything that is not a list.
 *
 * A non-array used to fall back to the empty list, and the two directions then
 * failed in OPPOSITE ways: `in` matched nothing, `notIn` matched everything. The
 * second is the dangerous one — an RLS policy `{ role: { notIn: deniedRoles } }`
 * whose `deniedRoles` arrived as a single string (a scalar from a config file, a
 * one-element list collapsed by a caller, a JSON body that wasn't validated)
 * compiled to `1 = 1` and dropped the restriction entirely, with nothing to
 * signal it.
 *
 * Refused rather than widened to a one-element list, which would also have
 * matched the "correct" rows here: `WhereInput` types both operators as arrays,
 * so a scalar reaching this point is a mistake upstream, and quietly repairing
 * it leaves the caller a predicate whose meaning depends on a coercion they
 * never asked for. `BAD_REQUEST`, not `INTERNAL` — the value usually originates
 * with the caller, and the runtime renders it as a 400 they can act on.
 *
 * An explicitly EMPTY list is untouched. It is a real predicate that says
 * something, and it says it in both directions.
 */
const compileInList = <T>(
    field: string,
    reference: T,
    keyword: "IN" | "NOT IN",
    value: unknown,
    strategy: WhereSqlStrategy<T>,
    fragments: WhereFragments<T>,
): T => {
    if (!Array.isArray(value)) {
        throw new LunoraError(
            "BAD_REQUEST",
            `\`${keyword === "IN" ? "in" : "notIn"}\` on "${field}" expects an array of values, received ${value === null ? "null" : typeof value}`,
        );
    }

    const items: unknown[] = value;

    if (items.length === 0) {
        // `IN ()` is a syntax error: an empty set matches nothing, its complement everything.
        return fragments.constant(keyword === "NOT IN");
    }

    const serialized = items.map((item) => strategy.serialize(item, field));
    const negated = keyword === "NOT IN";

    const comparable = comparableReference(field, reference, serialized, strategy);

    return strategy.inList ? strategy.inList(comparable, serialized, negated) : fragments.inList(comparable, serialized, negated, IN_LIST_DEFAULT_BUDGET);
};

/**
 * Placeholders every `in` / `notIn` list in one `where` may spend between them.
 *
 * Half of Workerd's per-statement parameter cap, leaving the other half for the
 * rest of the statement — the comparators, the cursor, the limit. It is a
 * whole-statement budget rather than a per-list one because three 40-item `in`
 * filters are ordinary app code and would otherwise bind 120 placeholders while
 * each list sat "within budget" on its own.
 *
 * The cap is SQLite's, and so is the default `inList` it feeds; a dialect that
 * overrides the hook is free to ignore the budget it is handed.
 */
const WHERE_LIST_PARAM_BUDGET = WORKERD_SQLITE_LIMITS.boundParams / 2;

/**
 * Placeholders every literal `IN (?, ?, …)` list in one Postgres or MySQL
 * `where` may spend between them.
 *
 * Both engines cap one statement at 65,535 bound parameters, so a literal list
 * past that failed outright — "bind message has … parameter formats but 0
 * parameters" on Postgres, "too many placeholders" on MySQL — where D1 took the
 * same filter as one `json_each` parameter. Close to the cap, so a list that
 * fits as placeholders keeps them, with the rest left for the other predicates,
 * and shared between the lists the way the SQLite budget is (see
 * {@link serverInList}).
 */
const SERVER_LIST_PARAM_BUDGET = 60_000;

/** A wide list split by the storage type of its values, each part JSON-safe. */
interface WideListParts {
    /** Bytes, hex-encoded, for the engine to decode back into the same BLOBs. */
    bytes: string[];
    hasNull: boolean;
    numbers: number[];
    strings: string[];
}

/**
 * Split a wide list's serialized values by type, refusing one JSON cannot carry
 * exactly (see `isJsonSafe`) — silently binding it as something else would
 * change which rows match.
 */
const splitWideList = (items: ReadonlyArray<unknown>, literalMax: number): WideListParts => {
    const parts: WideListParts = { bytes: [], hasNull: false, numbers: [], strings: [] };

    for (const item of items) {
        if (item === null) {
            parts.hasNull = true;
        } else if (item instanceof Uint8Array) {
            parts.bytes.push(Array.from(item, (byte) => byte.toString(16).padStart(2, "0")).join(""));
        } else if (typeof item === "number" && isJsonSafe(item)) {
            parts.numbers.push(item);
        } else if (typeof item === "string" && isJsonSafe(item)) {
            parts.strings.push(item);
        } else {
            throw new LunoraError(
                "BAD_REQUEST",
                `an "in" list of ${String(items.length)} values holds a value that cannot be bound as one parameter (a non-finite number, or malformed text). Narrow the list to ${String(literalMax)} values or fewer.`,
            );
        }
    }

    return parts;
};

/** One membership test per value type — a column holds one type, so only one ever matches. */
const wideListTests = (engine: "mysql" | "postgres", reference: SQL, parts: WideListParts): SQL[] => {
    const tests: SQL[] = [];
    const value = sql.identifier("v");
    const alias = sql.identifier("__in__");

    // Postgres: `jsonb_array_elements_text` over ONE text parameter cast to
    // `jsonb` on the server. A JS array bound to `= ANY($1)` depends on the
    // driver inferring an array type: postgres.js with `fetch_types: false` — the
    // setting Hyperdrive recommends — sends it as a malformed array literal, and
    // a bytes array fails with any driver that sends it untyped.
    //
    // The parameter is declared `text` and only then cast: typed `jsonb`
    // directly, a driver that reads parameter types (postgres.js does) serialises
    // the already-JSON string as JSON again, and the server sees one scalar.
    const postgresElements = (list: ReadonlyArray<unknown>): SQL => sql`jsonb_array_elements_text(CAST(CAST(${JSON.stringify(list)} AS text) AS jsonb))`;
    // MySQL: `JSON_TABLE` over one JSON parameter — MySQL has no array type.
    const mysqlRows = (list: ReadonlyArray<unknown>, type: string): SQL =>
        sql`JSON_TABLE(${JSON.stringify(list)}, '$[*]' COLUMNS (${value} ${sql.raw(type)} PATH '$')) ${alias}`;

    if (parts.strings.length > 0) {
        // MySQL strings are converted to the connection character set, which
        // leaves them comparable under the COLUMN's collation the way a bound
        // literal is: a table created before its text columns were pinned to a
        // binary collation keeps a case-folding `utf8mb4_0900_ai_ci`, and a
        // binary comparison would silently drop the rows a literal list matches.
        // A column on another legacy collation (`utf8mb4_general_ci`,
        // `utf8mb4_unicode_ci`) is refused by MySQL with "Illegal mix of
        // collations" — loudly, never as a wrong answer; `@lunora/hyperdrive`'s
        // dialect documents the one-off conversion.
        tests.push(
            engine === "postgres"
                ? sql`${reference} IN (SELECT ${postgresElements(parts.strings)})`
                : sql`${reference} IN (SELECT CONVERT(${value} USING utf8mb4) FROM ${mysqlRows(parts.strings, "LONGTEXT")})`,
        );
    }

    if (parts.numbers.length > 0) {
        tests.push(
            engine === "postgres"
                ? sql`${reference} IN (SELECT CAST(${postgresElements(parts.numbers)} AS double precision))`
                : sql`${reference} IN (SELECT ${value} FROM ${mysqlRows(parts.numbers, "DOUBLE")})`,
        );
    }

    if (parts.bytes.length > 0) {
        tests.push(
            engine === "postgres"
                ? sql`${reference} IN (SELECT decode(${postgresElements(parts.bytes)}, 'hex'))`
                : sql`${reference} IN (SELECT UNHEX(${value}) FROM ${mysqlRows(parts.bytes, "LONGTEXT")})`,
        );
    }

    return tests;
};

/**
 * The `IN` / `NOT IN` rendering for Postgres and MySQL: one placeholder per
 * item while the list fits its share of {@link SERVER_LIST_PARAM_BUDGET}, and
 * past it the whole list as ONE bound JSON parameter the engine unpacks, the way
 * SQLite's `json_each` form carries it (see {@link wideListTests}).
 *
 * The share is scaled off the SQLite `budget` `compileWhereSql` hands every
 * list — that budget is already the statement's list allowance divided by the
 * number of lists — so seven wide lists in one `where` switch early enough that
 * together they stay under the cap, instead of each fitting on its own.
 *
 * NULL keeps SQL's rules: it matches nothing in an `IN` list, and a `NOT IN`
 * list holding it matches no row. A miss against it stays UNKNOWN rather than
 * false, so a `NOT` around the list (a forbid) still excludes that row.
 */
const serverInList =
    (engine: "mysql" | "postgres") =>
    (reference: SQL, items: ReadonlyArray<unknown>, negated: boolean, budget = WHERE_LIST_PARAM_BUDGET): SQL => {
        const literalMax = Math.floor((SERVER_LIST_PARAM_BUDGET * budget) / WHERE_LIST_PARAM_BUDGET);

        if (items.length <= literalMax) {
            const list = sql.join(
                // eslint-disable-next-line no-restricted-syntax -- drizzle tagged-template SQL binding a value, not a string conversion
                items.map((item) => sql`${item}`),
                sql`, `,
            );

            return negated ? sql`${reference} NOT IN (${list})` : sql`${reference} IN (${list})`;
        }

        const parts = splitWideList(items, literalMax);
        const tests = wideListTests(engine, reference, parts);
        // A NULL in the list makes a miss UNKNOWN rather than false, which a `NOT` around the filter must still see.
        // `1 = NULL` is that UNKNOWN, typed boolean on both engines.
        const unknown = parts.hasNull ? [sql`1 = NULL`] : [];
        const terms = [...tests, ...unknown];
        const members = terms.length === 1 ? (terms[0] as SQL) : sql`(${sql.join(terms, sql` OR `)})`;

        return negated ? sql`NOT (${members})` : members;
    };

const compileFieldOperators = <T>(field: string, reference: T, operators: FieldOperators, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T[] => {
    const record = operators as Record<string, unknown>;
    const clauses: T[] = [];

    for (const operator of OPERATOR_KEYS) {
        if (!(operator in record)) {
            continue;
        }

        const value = record[operator];
        const comparator = BINARY_COMPARATORS[operator];

        if (comparator) {
            clauses.push(
                compileComparator(
                    field,
                    reference,
                    operator,
                    comparator,
                    value,
                    strategy,
                    fragments,
                    (operators as { [SEEK_RANGE]?: boolean })[SEEK_RANGE] === true,
                ),
            );
        } else if (operator === "isNull") {
            if (typeof value !== "boolean") {
                throw new LunoraError("BAD_REQUEST", `\`isNull\` on "${field}" expects true or false, received ${describeOperand(value)}`);
            }

            clauses.push(fragments.nullCheck(reference, !value));
        } else if (operator === "contains") {
            clauses.push(compileContains(field, reference, value, strategy, fragments));
        } else {
            clauses.push(compileInList(field, reference, operator === "in" ? "IN" : "NOT IN", value, strategy, fragments));
        }
    }

    return clauses;
};

/** Compile a single `field: value` pair — operator object or equality shorthand. */
const compileField = <T>(field: string, value: unknown, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T[] => {
    const reference = strategy.fieldRef(field);

    if (isOperatorObject(value)) {
        return compileFieldOperators(field, reference, value, strategy, fragments);
    }

    return [compileComparator(field, reference, "eq", "=", value, strategy, fragments, false)];
};

/**
 * Join compiled clauses with a boolean connector, wrapping each in parens.
 *
 * Split in half rather than chained flat, because SQLite parses `a AND b AND c`
 * left-deep: one expression-tree node per clause, against Workerd's
 * `SQLITE_LIMIT_EXPR_DEPTH` of 100 where stock SQLite allows 1,000. A `where`
 * assembled programmatically — a filter builder, an RLS policy merged into a
 * caller's predicate, an `OR` over a long id list — reaches that in a way no
 * hand-written predicate would, and fails to parse rather than running slowly.
 * Halving makes the tree log2(n) deep: 200 clauses go from 200 to 8.
 *
 * `AND` and `OR` are associative under SQL's three-valued logic, so regrouping
 * cannot change what matches — `(a AND b) AND c` and `a AND (b AND c)` agree on
 * true, false and NULL alike — and the left half always comes first, so bound
 * parameters number exactly as they did flat. SQLite's own `whereSplit` recurses
 * into both children of an `AND` node, so the planner decomposes a balanced tree
 * into the same term set it got from a chain: index selection is unaffected.
 *
 * Solves the same shape of problem as `unionAll` in `./drizzle`, which nests the
 * compound-`SELECT` chain against its own ceiling.
 */
const joinClauses = <T>(clauses: T[], connector: "AND" | "OR", fragments: WhereFragments<T>): T | undefined => {
    // Both halves of a split are non-empty and strictly smaller, so the
    // recursion always reaches this case.
    if (clauses.length <= 1) {
        return clauses[0];
    }

    const middle = Math.floor(clauses.length / 2);

    return fragments.connect(
        joinClauses(clauses.slice(0, middle), connector, fragments) as T,
        joinClauses(clauses.slice(middle), connector, fragments) as T,
        connector,
    );
};

const compileGroup = <T>(value: unknown, connector: "AND" | "OR", strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T | undefined => {
    // A group that is not a list used to compile as an empty one: an `AND` then constrained nothing (allow-all).
    if (!Array.isArray(value)) {
        throw new LunoraError("BAD_REQUEST", `\`${connector}\` expects a list of predicates, received ${describeOperand(value)}`);
    }

    const branches: unknown[] = value;
    const parts: T[] = [];

    for (const branch of branches) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with compileNode
        const compiled = compileNode((branch ?? {}) as WhereInput, strategy, fragments);

        if (compiled !== undefined) {
            parts.push(compiled);
        } else if (connector === "OR") {
            // A branch that compiles to nothing constrains nothing: it is TRUE, and
            // so is any OR holding it. Dropping it instead narrowed
            // `{ OR: [allowAll(), X] }` to `X`, while the JS matcher `rls()` runs
            // on every row admits everything.
            return undefined;
        }
    }

    // An OR over zero branches matches nothing; an AND over zero (or only vacuous) branches matches everything.
    if (parts.length === 0) {
        return connector === "OR" ? fragments.constant(false) : undefined;
    }

    return joinClauses(parts, connector, fragments);
};

const STRUCTURAL_KEYS = new Set<string>(["AND", "NOT", "OR"]);

/**
 * Refuse the key the relation marker used to be written under. The marker is a symbol now, so a string key of
 * this name is a caller's attempt to forge one (or a column that happens to share the name, which a field-name
 * rule is the place to catch); either way it must not be read as a field.
 */
const refuseForgedMarker = (): never => {
    throw new LunoraError("BAD_REQUEST", `where: "${FORGED_RELATION_EXISTS_FIELD}" is reserved and cannot be used as a field name`);
};

/**
 * Deep scan of a caller-supplied value for the reserved string key, at any depth (boolean groups, operator
 * objects, relation nodes, nested `with` hops). The compiler refuses it where it meets it; this is for the
 * paths that hand a caller's `where` on without compiling it first, so the refusal comes before any read.
 */
const assertNoForgedRelationMarker = (value: unknown): void => {
    if (value === null || typeof value !== "object") {
        return;
    }

    if (Array.isArray(value)) {
        for (const item of value) {
            assertNoForgedRelationMarker(item);
        }

        return;
    }

    for (const [key, nested] of Object.entries(value)) {
        if (key === FORGED_RELATION_EXISTS_FIELD) {
            refuseForgedMarker();
        }

        assertNoForgedRelationMarker(nested);
    }
};

/** Compile a structural key (`AND`/`OR`/`NOT`) → its SQL, or `undefined` when the branch is vacuous. */
const compileStructuralKey = <T>(key: string, value: unknown, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T | undefined => {
    if (key === "NOT") {
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
            throw new LunoraError("BAD_REQUEST", `\`NOT\` expects a predicate object, received ${describeOperand(value)}`);
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with compileNode
        const inner = compileNode(value as WhereInput, strategy, fragments);

        // `NOT` of a vacuous (TRUE) predicate is FALSE, as the JS matcher has it.
        return inner === undefined ? fragments.constant(false) : fragments.negate(inner);
    }

    return compileGroup(value, key as "AND" | "OR", strategy, fragments);
};

const compileRelationMarker = <T>(marker: unknown, strategy: WhereSqlStrategy<T>): T => {
    if (!strategy.relationExists) {
        throw new LunoraError("INTERNAL", "encountered a relation EXISTS marker without a relationExists strategy hook");
    }

    return strategy.relationExists(marker);
};

const compileNode = <T>(where: WhereInput, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T | undefined => {
    const clauses: T[] = [];

    // Own symbol keys are invisible to `Object.entries`, which is what keeps the marker out of a caller's JSON.
    const marker = where[RELATION_EXISTS_KEY];

    if (marker !== undefined) {
        clauses.push(compileRelationMarker(marker, strategy));
    }

    for (const [key, value] of Object.entries(where)) {
        if (key === FORGED_RELATION_EXISTS_FIELD) {
            refuseForgedMarker();
        }

        // An `undefined` AND/OR/NOT is an absent key (JSON drops it too): no constraint.
        if (value === undefined && STRUCTURAL_KEYS.has(key)) {
            continue;
        }

        if (STRUCTURAL_KEYS.has(key)) {
            const compiled = compileStructuralKey(key, value, strategy, fragments);

            if (compiled !== undefined) {
                clauses.push(compiled);
            }
        } else {
            clauses.push(...compileField(key, value, strategy, fragments));
        }
    }

    return joinClauses(clauses, "AND", fragments);
};

/**
 * Extra placeholders a path leaf spends once it is read as a REAL: the wrapped reference repeats, and each copy
 * binds the path again. Counted whenever the operand is a large double, whether or not this engine wraps — an
 * over-count only narrows a list.
 */
const realReferenceParams = (operand: unknown): number =>
    isLargeDouble(operand) || (Array.isArray(operand) && operand.some((item) => isLargeDouble(item))) ? 2 : 0;

/** The relation marker is a symbol key, so `Object.entries` never reaches it; it counts as one bound parameter. */
const markerParams = (node: WhereInput): number => (node[RELATION_EXISTS_KEY] === undefined ? 0 : 1);

/**
 * What the tree spends: how many `in`/`notIn` lists it holds (so the budget above
 * can be split between them) and how many placeholders everything ELSE binds.
 *
 * The scalar count is what stops the budget from being a fiction. It was a fixed
 * half of the cap, which assumed the other half covered "the comparators, the
 * cursor, the limit" — but a keyset seek is not a fixed cost. It binds `2k-1`
 * placeholders for `k` sort columns and `paginateWhere` can AND two of them, so a
 * page over a wide `orderBy` spends far more than a lists-only budget accounts
 * for, and the two together overrun the per-statement cap.
 *
 * Deliberately approximate, and only ever in the direction that TIGHTENS the
 * list budget: `isNull` binds nothing but is counted as one, and a
 * relation EXISTS marker counts as one rather than recursing into the
 * subquery it compiles to. An over-count narrows a list; an under-count would be
 * the failure this exists to prevent.
 */
const countParams = (node: unknown): { lists: number; scalars: number } => {
    let lists = 0;
    let scalars = 0;

    const absorb = (branch: unknown): void => {
        const nested = countParams(branch);

        lists += nested.lists;
        scalars += nested.scalars;
    };

    if (Array.isArray(node)) {
        for (const branch of node) {
            absorb(branch);
        }

        return { lists, scalars };
    }

    if (node === null || typeof node !== "object") {
        return { lists, scalars };
    }

    scalars += markerParams(node as WhereInput);

    for (const [key, value] of Object.entries(node)) {
        if (key === "in" || key === "notIn") {
            lists += 1;
        }
        // A structural branch, or a field whose value is an operator object —
        // both recurse. Anything else is a field bound to one literal.
        else if (key === "AND" || key === "NOT" || key === "OR" || isOperatorObject(value)) {
            absorb(value);

            // Where a dialect binds the path (sql-store on SQLite), every operator reads it once and a range reads
            // it again in its type test. Strategies that inline the path only overcount, which is safe.
            if (isFieldPath(key)) {
                const operators = Object.keys(value as object);

                scalars += operators.length + operators.filter((operator) => RANGE_OPERATOR_KEYS.has(operator)).length;
                scalars += Object.values(value as object).reduce((total: number, operand) => total + realReferenceParams(operand), 0);
            }
        } else {
            scalars += isFieldPath(key) ? 2 + realReferenceParams(value) : 1;
        }
    }

    return { lists, scalars };
};

/**
 * Compile with `fragments`, then close the result in parentheses when its top
 * node is a connective — see {@link compileWhereSql}.
 *
 * "Top node is a connective" is decided by what the traversal BUILT, not by the
 * input's keys: `{ a: 1, b: 2 }` has no `AND` key and still compiles to
 * `(a) AND (b)`, and `{ AND: [{ OR: [x, y] }, {}] }` compiles to the bare OR
 * because the vacuous branch drops out. Every connective goes through
 * `fragments.connect`, and a single clause is passed up by identity, so the
 * result is a connective exactly when it is one of the values `connect`
 * returned during this compile.
 */
const compileDelimited = <T>(where: WhereInput, strategy: WhereSqlStrategy<T>, fragments: WhereFragments<T>): T | undefined => {
    const connectives = new Set<T>();
    const tracked: WhereFragments<T> = {
        ...fragments,
        connect: (left, right, connector) => {
            const joined = fragments.connect(left, right, connector);

            connectives.add(joined);

            return joined;
        },
    };

    const compiled = compileNode(where, strategy, tracked);

    return compiled !== undefined && connectives.has(compiled) ? fragments.group(compiled) : compiled;
};

/**
 * Compile a structural {@link WhereInput} into a drizzle `SQL` predicate, or
 * `undefined` when the input imposes no constraint (empty `where`).
 *
 * The result is self-delimited: when its top node is an `AND` / `OR` it comes
 * back wrapped in parentheses, so a caller may splice it next to another clause
 * (`id = ? AND <where>`, `<correlation> AND <where>`, `<range> AND <scope>`)
 * without regrouping it. A bare `(a) OR (b)` spliced as `x AND (a) OR (b)`
 * runs as `(x AND a) OR b`, because `AND` binds tighter than `OR` — the guard
 * `x` then binds only the first branch.
 */
export const compileWhereSql = <T = SQL>(
    where: WhereInput | undefined,
    strategy: WhereSqlStrategy<T>,
    // Defaulted so `@lunora/sql-store` — which wants exactly this — passes
    // nothing and is unaffected by the parameterisation.
    fragments: WhereFragments<T> = drizzleFragments as unknown as WhereFragments<T>,
    // Placeholders the REST of the statement binds outside this `where` — a
    // search's term predicates, say — taken off the list budget up front.
    reservedParams = 0,
): T | undefined => {
    // `ownKeys`, not `keys`: a tree holding only the relation marker has a symbol key and no string key.
    if (!where || Reflect.ownKeys(where).length === 0) {
        return undefined;
    }

    const { lists: listCount, scalars } = countParams(where);

    if (listCount === 0) {
        return compileDelimited(where, strategy, fragments);
    }

    // Split the statement's list budget across however many lists the tree
    // holds, so each one switches to its dialect's bounded form early enough
    // that the total still fits. `Math.max(1, …)` keeps a pathologically wide
    // `where` from computing a 0-placeholder budget; past 50 lists the
    // one-placeholder floor per list is itself the ceiling, and `maxInValues` /
    // the procedure's own arg validation is what bounds that.
    //
    // `Math.min` against what the rest of the tree has NOT already spent: the
    // half-cap is a ceiling, never a floor, so this only ever tightens. A page
    // whose keyset seek is wide gets a correspondingly narrower list budget
    // instead of the two overrunning the cap between them.
    const perList = Math.max(1, Math.floor(Math.min(WHERE_LIST_PARAM_BUDGET, WORKERD_SQLITE_LIMITS.boundParams - scalars - reservedParams) / listCount));

    // Rebinding `inList` is how the per-list budget reaches the leaf. A strategy
    // that supplied its own hook keeps it (bound to the budget); one that did not
    // gets the builder's default, bound the same way.
    const inList =
        strategy.inList ??
        ((reference: T, items: ReadonlyArray<unknown>, negated: boolean, budget?: number) => fragments.inList(reference, items, negated, budget ?? perList));

    return compileDelimited(where, { ...strategy, inList: (reference, items, negated) => inList(reference, items, negated, perList) }, fragments);
};

export { assertNoForgedRelationMarker, serverInList };
export type { WhereSqlStrategy };

export { type RangeOperandType } from "../../../shared/json-field-path";
