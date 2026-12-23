/**
 * The JS twin of `@lunora/shard-engine`'s `where-sql.ts` — the same `WhereInput`
 * tree, evaluated against a document in memory instead of compiled to SQL.
 *
 * Two callers need it: the legacy `query()` reader, which has no `baseWhere`
 * seam and pushes the policy predicate down as a row-by-row `.filter()`, and
 * every write gate, which has a candidate or pre-write row and no query to run
 * at all. Both must agree with the compiler, because the same policy is read
 * through SQL and written through this — a predicate that admits a row here and
 * hides it there produces a row the writer can create and no reader can see.
 *
 * So this file is a deliberate parallel implementation, and the parity is the
 * contract: the operator set matches `where-sql.ts` case by case, three-valued
 * logic included, and the divergences that remain are named on
 * {@link matchesOperators}. The truth table is pinned in
 * `__tests__/rls-null-semantics.test.ts`, every row of it produced by running
 * the compiled SQL on `node:sqlite` rather than reasoned about.
 *
 * Extracted from `./middleware` verbatim so the two compilers can be read side
 * by side; `matchesWhere` is still re-exported there for the in-process test
 * harness.
 */
import { LunoraError } from "@lunora/errors";
// `isPlainObject` comes from the wire codec rather than being re-declared here.
// The prototype check it carries is load-bearing: a local `typeof === "object"`
// variant counted a `Date`, a `Uint8Array` or a `Map` as a plain object, so
// `isOperatorBag` saw zero own enumerable keys, its `every` was vacuously true,
// and `matchesOperators` returned true having checked nothing — making
// `where: { createdAt: someDate }` match EVERY row on the write-decision paths
// and the JS reader instead of comparing by equality. The codec needs the exact
// same predicate for the same reason (a class instance has no own enumerable
// keys and would silently encode to `{}`). `Array.isArray` is subsumed: an
// array's prototype is `Array.prototype`, not `Object.prototype`.
import { isPlainObject, needsWireEncoding, WIRE_TAG } from "@lunora/wire";

import { toBase64 } from "../../../../shared/base64";
import { isFieldPath, rangeOperandType, readFieldPath, rootOfFieldPath } from "../../../../shared/json-field-path";
import { isRelationPredicate } from "../../../../shared/relation-operators";
import type { WhereInput } from "./types";

/** Operator keys the JS evaluator recognises. Mirrors `FieldOperators` from the SQL compiler. */
const OPERATOR_KEYS = ["contains", "eq", "gt", "gte", "in", "isNull", "lt", "lte", "ne", "notIn"] as const;

/**
 * SQL's three truth values, carried explicitly instead of being folded into a
 * boolean.
 *
 * A comparison against NULL is neither true nor false: `role <> 'admin'` over a
 * NULL cell is UNKNOWN. At the top of a `WHERE` that behaves like `false` — the
 * row is not returned — which is why collapsing it early looks harmless. It is
 * not, because `NOT` is not a boolean negation over three values: `NOT UNKNOWN`
 * is UNKNOWN, still excluded, whereas `!false` is `true` and ADMITS the row.
 * `{ NOT: { role: { ne: "admin" } } }` against `{ role: null }` is exactly that
 * case, and on a write gate it is fail-open.
 *
 * So the three values travel to the top of the tree and collapse exactly once,
 * in {@link matchesWhere}. Nothing below it has to reason about whether UNKNOWN
 * happens to be safe at its own position.
 *
 * They are an ordered lattice (FALSE < UNKNOWN < TRUE) because that is what
 * makes the connectives one-liners: Kleene AND is the minimum, OR the maximum,
 * NOT the reflection.
 */
const FALSE = -1;

const UNKNOWN = 0;

const TRUE = 1;

type Ternary = -1 | 0 | 1;

/** Lift a two-valued answer (one that cannot be UNKNOWN) into the lattice. */
const ternaryOf = (value: boolean): Ternary => (value ? TRUE : FALSE);

/** Kleene AND: `FALSE` beats everything, UNKNOWN beats `TRUE`. */
const kleeneAnd = (left: Ternary, right: Ternary): Ternary => (left < right ? left : right);

/** Kleene OR: `TRUE` beats everything, UNKNOWN beats `FALSE`. */
const kleeneOr = (left: Ternary, right: Ternary): Ternary => (left > right ? left : right);

/** Kleene NOT — UNKNOWN negates to itself, which is what `!` gets wrong. */
const kleeneNot = (value: Ternary): Ternary => (value === UNKNOWN ? UNKNOWN : ternaryOf(value === FALSE));

/**
 * SQL NULL semantics for ordered comparators: `null`/`undefined` never
 * compares as less-than/greater-than anything. Without this guard JS would
 * silently coerce `null` to `0` and let `null < 5` evaluate truthy — surprising
 * and at odds with the SQL compiler the predicate flows through on reads.
 */
const isOrderable = (value: unknown): value is bigint | number | string => {
    const type = typeof value;

    return type === "number" || type === "string" || type === "bigint";
};

/**
 * SQL NULL, as a document sees it: an explicit `null` and an absent column are
 * the same missing value (what the `isNull` operator has always treated them as).
 */
const isSqlNull = (value: unknown): boolean => value === null || value === undefined;

/**
 * NaN has no SQL value of its own: an untyped column stores it under an ordered key, a REAL column as
 * NULL. A read proof cannot decide a comparison with it either way.
 */
const isNan = (value: unknown): boolean => typeof value === "number" && Number.isNaN(value);

/** How a malformed operand reads in an error message: `null` and arrays by name, the rest by `typeof`. */
const describeOperand = (value: unknown): string => {
    if (value === null) {
        return "null";
    }

    return Array.isArray(value) ? "an array" : typeof value;
};

/**
 * Refuse an `undefined` comparison operand.
 *
 * `{ ownerId: undefined }` — or its long form `{ ownerId: { eq: undefined } }` —
 * is a dropped variable, not a predicate, and the SQL compiler treats it as one:
 * `compileComparator` deliberately does NOT fold `undefined` into `IS NULL` and
 * binds the placeholder instead, so the driver rejects the statement and the
 * mistake surfaces where it was made. The JS evaluator compared with `!==`, so
 * the same mistake quietly matched every row whose column was absent — and on a
 * write gate that is a row admitted by a policy that never really ran. Same
 * failure, made loud in the same place.
 */
const assertOperandDefined = (field: string, operator: string, value: unknown): void => {
    if (value === undefined) {
        throw new LunoraError("BAD_REQUEST", `\`${operator}\` on "${field}" received undefined; a comparison needs a value`);
    }
};

/** The ordered comparators, as functions. Only reached once both sides are {@link isOrderable}. */
const ORDERED_COMPARATORS: Record<string, (left: unknown, right: unknown) => boolean> = {
    gt: (left, right) => (left as number) > (right as number),
    gte: (left, right) => (left as number) >= (right as number),
    lt: (left, right) => (left as number) < (right as number),
    lte: (left, right) => (left as number) <= (right as number),
};

/**
 * Evaluate the ordered comparators (`lt`/`lte`/`gt`/`gte`) of an operator bag.
 *
 * A NULL *operand* is FALSE rather than UNKNOWN — the one place the compiler
 * itself collapses: `compileComparator` emits a literal `0 = 1` for `col > NULL`,
 * so `NOT (col > NULL)` matches every row, NULL cells included. A NULL *cell*
 * against a real operand is UNKNOWN like any other comparison. A non-orderable
 * pair (an object, a boolean) is FALSE rather than coercing.
 *
 * A range over a PATH follows the SQL stores' rule instead: it is bracketed to the operand's JSON type
 * (`rangeOperandType`, shared with the compiler), so `"30" > 5` is FALSE, a boolean operand compares booleans, and an
 * operand that is none of number, string or boolean (a bigint, an object) matches nothing.
 */

/**
 * SQLite orders text by UTF-8 bytes, which is code point order; JS orders UTF-16 code units. The two
 * disagree when a character above U+FFFF meets one between U+E000 and U+FFFF.
 */
const ordersTextDifferentlyInSql = (left: string, right: string): boolean => {
    const rightPoints: number[] = [];

    for (const character of right) {
        rightPoints.push(character.codePointAt(0) ?? 0);
    }

    let index = 0;
    let byCodePoint: number | undefined;

    for (const character of left) {
        const difference = (character.codePointAt(0) ?? 0) - (rightPoints[index] ?? -1);

        if (index >= rightPoints.length || difference !== 0) {
            byCodePoint = Math.sign(difference);
            break;
        }

        index += 1;
    }

    byCodePoint ??= index < rightPoints.length ? -1 : 0;

    return byCodePoint !== (left < right ? -1 : Number(left > right));
};

/**
 * Printable ASCII: the only text whose weights this matcher knows under every folding collation. Past
 * it a collation expands, contracts or ignores characters (`ß` equals `ss` under
 * `utf8mb4_0900_ai_ci`, `é` equals `e`, a control character weighs nothing), so a comparison
 * involving other text is not decided.
 */
const PLAIN_TEXT = /^[\u0020-\u007E]*$/u;

const ALPHANUMERIC = /^[\da-z]$/u;

const isPlainText = (value: string): boolean => PLAIN_TEXT.test(value);

/**
 * Printable ASCII as a case-folding PAD SPACE collation compares it: a MySQL column created before
 * `@lunora/hyperdrive` pinned `utf8mb4_0900_bin` keeps one, so `"Admin" = "admin"` there.
 */
const foldText = (value: string): string => value.toLowerCase().trimEnd();

/** Whether such a collation could equate two different strings. */
const foldsEqual = (left: string, right: string): boolean =>
    left !== right && (!isPlainText(left) || !isPlainText(right) || foldText(left) === foldText(right));

/**
 * Whether such a collation could order two strings otherwise than code units do. Collations weigh
 * punctuation differently (one below the digits, another between the letters), so only a pair first
 * told apart by a letter or a digit is ordered here.
 */
const foldsOrderDifferently = (left: string, right: string): boolean => {
    if (!isPlainText(left) || !isPlainText(right)) {
        return true;
    }

    const folded = [foldText(left), foldText(right)] as const;
    let at = 0;

    while (at < folded[0].length && folded[0][at] === folded[1][at]) {
        at += 1;
    }

    const toldBy = [folded[0][at], folded[1][at]] as const;

    if (toldBy[0] !== undefined && toldBy[1] !== undefined && !(ALPHANUMERIC.test(toldBy[0]) && ALPHANUMERIC.test(toldBy[1]))) {
        return true;
    }

    return Math.sign(folded[0] < folded[1] ? -1 : Number(folded[0] > folded[1])) !== (left < right ? -1 : Number(left > right));
};

/** A column range orders a boolean as 0 or 1 in SQL, which this matcher refuses to coerce. */
const ordersBooleanInSql = (documentValue: unknown, operand: unknown): boolean =>
    !isSqlNull(documentValue) && (typeof operand === "boolean" || typeof documentValue === "boolean");

/** The bytes of a byte value (an `ArrayBuffer` or a view of one), or `undefined` for anything else. */
const bytesOf = (value: unknown): Uint8Array | undefined => {
    if (value instanceof ArrayBuffer) {
        return new Uint8Array(value);
    }

    return ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : undefined;
};

/**
 * SQL orders the stored encodings, not JS values: a pair of different types (a number sorts below
 * any text there) or any other non-scalar operand is not decided by a JS comparison.
 */
const ordersByEncodingInSql = (documentValue: unknown, operand: unknown): boolean =>
    !isSqlNull(operand) && (!isOrderable(operand) || (!isSqlNull(documentValue) && typeof documentValue !== typeof operand));

const storedAsBytes = (value: unknown): boolean => value instanceof ArrayBuffer || value instanceof Uint8Array;

/** Raw byte order (memcmp, then length), which a native binary column (D1, Postgres, MySQL) sorts by. */
const byteOrder = (left: Uint8Array, right: Uint8Array): number => {
    const differing = left.findIndex((byte, index) => index >= right.length || byte !== right[index]);

    if (differing === -1) {
        return Math.sign(left.length - right.length);
    }

    return differing >= right.length ? 1 : Math.sign((left[differing] as number) - (right[differing] as number));
};

/**
 * A byte range, decided only where both stored orders agree: the shard store compares the base64
 * text it projects bytes to, a native binary column the raw bytes, and the two can disagree.
 * `undefined` when either side is not a byte value.
 */
const compareBytes = (operator: "gt" | "gte" | "lt" | "lte", documentValue: unknown, operand: unknown): Ternary | undefined => {
    const documentBytes = bytesOf(documentValue);
    const operandBytes = bytesOf(operand);

    if (documentBytes === undefined || operandBytes === undefined) {
        return undefined;
    }

    // Only an ArrayBuffer or a Uint8Array is stored as bytes; another view (a Uint16Array, a DataView) is stored
    // as encoded text, which SQL orders against bytes by storage class, not content.
    if (!storedAsBytes(documentValue) || !storedAsBytes(operand)) {
        return UNKNOWN;
    }

    const compare = ORDERED_COMPARATORS[operator] as (left: unknown, right: unknown) => boolean;
    const asText = compare(toBase64(documentBytes), toBase64(operandBytes));

    return asText === compare(byteOrder(documentBytes, operandBytes), 0) ? ternaryOf(asText) : UNKNOWN;
};

/**
 * How a comparison reads for SQL: `false` strictly, as the in-memory reader does; `"store"` as the
 * shard store's SQL read may decide it; `"any"` as any backing store may, so also under a legacy
 * folding MySQL collation and a path operand Postgres or MySQL cannot bind. A pair the reading cannot
 * decide is UNKNOWN.
 */
type SqlRead = "any" | "store" | false;

/** One range comparison of `matchesOrderedOperators`, its operand already checked as defined. */
const compareOrdered = (field: string, operator: "gt" | "gte" | "lt" | "lte", documentValue: unknown, operand: unknown, sqlRead: SqlRead): Ternary => {
    const onPath = isFieldPath(field);

    const asBytes = sqlRead && !onPath ? compareBytes(operator, documentValue, operand) : undefined;

    if (asBytes !== undefined) {
        return asBytes;
    }

    if (sqlRead && !onPath && (ordersBooleanInSql(documentValue, operand) || ordersByEncodingInSql(documentValue, operand))) {
        return UNKNOWN;
    }

    if (onPath ? rangeOperandType(operand) === undefined : !isOrderable(operand)) {
        return FALSE;
    }

    if (isSqlNull(documentValue) || (sqlRead && (isNan(documentValue) || isNan(operand)))) {
        return UNKNOWN;
    }

    if (
        sqlRead &&
        typeof documentValue === "string" &&
        typeof operand === "string" &&
        (ordersTextDifferentlyInSql(documentValue, operand) || (sqlRead === "any" && foldsOrderDifferently(documentValue, operand)))
    ) {
        return UNKNOWN;
    }

    const compare = ORDERED_COMPARATORS[operator] as (left: unknown, right: unknown) => boolean;
    const comparable = onPath ? typeof documentValue === typeof operand : isOrderable(documentValue);

    return ternaryOf(comparable && compare(documentValue, operand));
};

const matchesOrderedOperators = (field: string, documentValue: unknown, operators: Record<string, unknown>, sqlRead: SqlRead): Ternary => {
    let result: Ternary = TRUE;

    for (const operator of ["gt", "gte", "lt", "lte"] as const) {
        if (!(operator in operators)) {
            continue;
        }

        const operand = operators[operator];

        assertOperandDefined(field, operator, operand);

        result = kleeneAnd(result, compareOrdered(field, operator, documentValue, operand, sqlRead));
    }

    return result;
};

/**
 * Read an `in`/`notIn` operand as a list, refusing anything else.
 *
 * Mirrors the SQL compiler's `compileInList`, which throws for exactly this
 * reason: a scalar there compiled to `1 = 1` and dropped the restriction. The JS
 * evaluator's `notIn` used to do the same silently — a policy written to keep
 * `admin` rows out admitted one on WRITE — while the same predicate on a SQL
 * read raised `BAD_REQUEST`. Refused rather than widened to a one-element list,
 * so a caller never gets a predicate whose meaning depends on a coercion they
 * did not ask for.
 *
 * An `undefined` MEMBER is refused for the reason {@link assertOperandDefined}
 * gives: it is a dropped variable, and neither engine gives it a defensible
 * meaning — drizzle drops the bind, so `notIn: [undefined]` renders `NOT IN ()`
 * and matches every row. An explicitly EMPTY list is untouched; it is a real
 * predicate that says something, and it says it in both directions.
 */
const operandList = (field: string, operator: "in" | "notIn", value: unknown): ReadonlyArray<unknown> => {
    if (!Array.isArray(value)) {
        throw new LunoraError("BAD_REQUEST", `\`${operator}\` on "${field}" expects an array of values, received ${value === null ? "null" : typeof value}`);
    }

    if ((value as ReadonlyArray<unknown>).includes(undefined)) {
        throw new LunoraError("BAD_REQUEST", `\`${operator}\` on "${field}" received undefined inside its list; a comparison needs a value`);
    }

    return value as ReadonlyArray<unknown>;
};

/**
 * Equality as SQL sees it for a byte column (by content); `same` decides everything else. A byte
 * value at a dotted path is not compared by content: SQL reads it out of the column's stored JSON,
 * where it no longer equals the bound bytes, so content equality would admit a row no read returns.
 */
const sameValue = (field: string, left: unknown, right: unknown, same: (left: unknown, right: unknown) => boolean): boolean => {
    const leftBytes = bytesOf(left);
    const rightBytes = bytesOf(right);

    if (leftBytes !== undefined && rightBytes !== undefined && !field.includes(".")) {
        return leftBytes.length === rightBytes.length && leftBytes.every((byte, index) => byte === rightBytes[index]);
    }

    return same(left, right);
};

/** A path operand Postgres and MySQL bind as NULL, being no JSON (see `pathValueSql` in `@lunora/sql-store`). */
const unboundOnPath = (field: string, value: unknown): boolean => isFieldPath(field) && (typeof value === "bigint" || needsWireEncoding(value));

/** A bigint or byte value, which the store projects to text a string column value can equal. */
const storedAsText = (value: unknown): boolean => typeof value === "bigint" || bytesOf(value) !== undefined;

/** An object the store binds as its JSON text, which a string column value equals when it is that text. */
const storedAsJson = (text: unknown, value: unknown): boolean => {
    if (typeof text !== "string" || typeof value !== "object" || value === null || bytesOf(value) !== undefined) {
        return false;
    }

    try {
        return JSON.stringify(value) === text;
    } catch {
        return true;
    }
};

/**
 * Pairs SQL may find equal where strict equality does not: two strings a folding collation equates
 * (see {@link foldText}), a number and a string a numeric column's affinity converts, a boolean stored
 * and bound as 0 or 1 (so against a number, or a string that column converts), two distinct objects
 * compared by their stored JSON, an object and a string by that JSON's text, and a bigint or byte
 * value by the text the store projects it to. A read proof (`sqlRead`), a forbid's write check
 * included, cannot decide such a pair; an allowing write policy keeps strict equality. Only `"any"`
 * counts the folding collation.
 */
const sqlConflates = (left: unknown, right: unknown, sqlRead: SqlRead): boolean =>
    storedAsJson(left, right) ||
    storedAsJson(right, left) ||
    (sqlRead === "any" && typeof left === "string" && typeof right === "string" && foldsEqual(left, right)) ||
    (typeof left === "number" && typeof right === "string") ||
    (typeof left === "string" && typeof right === "number") ||
    (typeof left === "boolean" && typeof right === "number" && Number(left) === right) ||
    (typeof left === "number" && typeof right === "boolean" && left === Number(right)) ||
    (typeof left === "boolean" && typeof right === "string") ||
    (typeof left === "string" && typeof right === "boolean") ||
    (typeof left === "object" && left !== null && typeof right === "object" && right !== null && left !== right && bytesOf(left) === undefined) ||
    (typeof left === "string" && storedAsText(right)) ||
    (typeof right === "string" && storedAsText(left));

/**
 * `cell IN (list)` under three-valued logic, verified against SQLite:
 *
 * - an EMPTY list is FALSE, never UNKNOWN — it compiles to `0 = 1`, so its
 * negation (`notIn: []` → `1 = 1`) admits a NULL cell like any other row;
 * - a NULL cell is UNKNOWN whatever the list holds, so `IN` never admits one and
 * `NOT IN` never admits one either;
 * - a hit is TRUE;
 * - a miss is UNKNOWN when the list itself carries a NULL (SQL cannot tell
 * whether the unknown member was the match), FALSE otherwise.
 *
 * `notIn` is exactly {@link kleeneNot} of this, which is what `NOT IN` renders.
 * That mirror is what `in` was missing: `[null, "admin"].includes(null)` is
 * `true` in JS, so a NULL cell PASSED a membership check SQL excludes
 * unconditionally — the write admitted a row every read of the same policy then
 * hid.
 */
const matchesInList = (field: string, documentValue: unknown, list: ReadonlyArray<unknown>, sqlRead: SqlRead): Ternary => {
    if (list.length === 0) {
        return FALSE;
    }

    if (isSqlNull(documentValue)) {
        return UNKNOWN;
    }

    // `includes` semantics for the rest: NaN matches NaN, as the list check always did.
    if (list.some((item) => sameValue(field, item, documentValue, (left, right) => [left].includes(right)))) {
        return TRUE;
    }

    const undecided = (item: unknown): boolean =>
        sqlConflates(item, documentValue, sqlRead) || isNan(item) || isNan(documentValue) || (sqlRead === "any" && unboundOnPath(field, item));

    return list.some((item) => isSqlNull(item) || (sqlRead && undecided(item))) ? UNKNOWN : FALSE;
};

/**
 * Evaluate the membership + text comparators (`in`/`notIn`/`contains`/`isNull`)
 * of an operator bag.
 */
const ASCII_UPPER = /[A-Z]/gu;

/** SQLite's `lower()`: only ASCII letters fold, so `Σ` stays as it is. */
const foldAscii = (text: string): string => text.replaceAll(ASCII_UPPER, (letter) => letter.toLowerCase());

/** A hit under JS's Unicode lowercasing or SQLite's ASCII-only one. */
const includesFolded = (text: string, needle: string): boolean =>
    text.toLowerCase().includes(needle.toLowerCase()) || foldAscii(text).includes(foldAscii(needle));

const matchesMembershipOperators = (field: string, documentValue: unknown, operators: Record<string, unknown>, foldCase: SqlRead): Ternary => {
    let result: Ternary = TRUE;

    if ("in" in operators) {
        result = kleeneAnd(result, matchesInList(field, documentValue, operandList(field, "in", operators["in"]), foldCase));
    }

    if ("notIn" in operators) {
        result = kleeneAnd(result, kleeneNot(matchesInList(field, documentValue, operandList(field, "notIn", operators["notIn"]), foldCase)));
    }

    if ("contains" in operators) {
        const needle = operators["contains"];

        assertOperandDefined(field, "contains", needle);

        // `instr(lower(col), lower(?)) > 0` is UNKNOWN on a NULL cell like every
        // other comparison — `instr` propagates the NULL and `NULL > 0` is UNKNOWN.
        // With `foldCase` the verdict stands for the SQL read, whose case folding depends on the
        // engine (SQLite folds ASCII only) and which searches a non-text cell in a stored text form
        // of its own. Only an exact hit or a miss under every folding is certain there.
        const isText = typeof documentValue === "string" && typeof needle === "string";
        const exact = isText && documentValue.includes(needle);
        // An untyped column stores text that starts with the wire marker with the marker doubled, and searches that.
        const uncertain =
            foldCase &&
            (isText
                ? !exact &&
                  (includesFolded(documentValue, needle) ||
                      (foldCase === "any" && (!isPlainText(documentValue) || !isPlainText(needle))) ||
                      documentValue.startsWith(WIRE_TAG))
                : !isSqlNull(documentValue));

        result = isSqlNull(documentValue) || uncertain ? kleeneAnd(result, UNKNOWN) : kleeneAnd(result, ternaryOf(exact));
    }

    if ("isNull" in operators) {
        // The one total operator: `IS [NOT] NULL` answers true or false for every
        // cell and is never UNKNOWN. Only a boolean operand is read, as the compiler does.
        if (typeof operators["isNull"] !== "boolean") {
            throw new LunoraError("BAD_REQUEST", `\`isNull\` on "${field}" expects true or false, received ${describeOperand(operators["isNull"])}`);
        }

        result = kleeneAnd(result, ternaryOf(operators["isNull"] === isSqlNull(documentValue)));
    }

    return result;
};

/**
 * `cell = operand` (or `<>` when `equal` is false) under three-valued logic.
 *
 * A `null` operand folds to `IS NULL` / `IS NOT NULL` — the only shape that
 * matches (or excludes) a NULL cell at all, and what `compileComparator` emits.
 * Against any other operand a NULL cell is UNKNOWN: excluded at the top of a
 * `WHERE`, and still excluded under a `NOT`.
 */
const compareNullable = (field: string, documentValue: unknown, operand: unknown, equal: boolean, sqlRead: SqlRead): Ternary => {
    if (operand === null) {
        return ternaryOf(equal === isSqlNull(documentValue));
    }

    if (isSqlNull(documentValue)) {
        return UNKNOWN;
    }

    if (
        sqlRead &&
        (sqlConflates(documentValue, operand, sqlRead) || isNan(documentValue) || isNan(operand) || (sqlRead === "any" && unboundOnPath(field, operand)))
    ) {
        return UNKNOWN;
    }

    return ternaryOf(equal === sameValue(field, documentValue, operand, (left, right) => left === right));
};

/** Evaluate the equality comparators (`eq`/`ne`) of an operator bag. */
const matchesEqualityOperators = (field: string, documentValue: unknown, operators: Record<string, unknown>, sqlRead: SqlRead): Ternary => {
    let result: Ternary = TRUE;

    if ("eq" in operators) {
        assertOperandDefined(field, "eq", operators["eq"]);

        result = kleeneAnd(result, compareNullable(field, documentValue, operators["eq"], true, sqlRead));
    }

    if ("ne" in operators) {
        assertOperandDefined(field, "ne", operators["ne"]);

        result = kleeneAnd(result, compareNullable(field, documentValue, operators["ne"], false, sqlRead));
    }

    return result;
};

/**
 * Evaluate an operator bag (`{ eq, ne, in, … }`) against a single document
 * value, under the same three-valued logic SQL uses. `field` is carried to name
 * the column in the error a malformed operand raises.
 *
 * Every clause is evaluated rather than short-circuited: a malformed operand is
 * a caller mistake and has to be loud whatever the other clauses decide.
 *
 * **Parity with `where-sql.ts`, and where it stops.** The operator set, the NULL
 * behaviour of each one and the refusal of malformed operands all match the
 * compiler case by case, verified against SQLite — the pinned truth table lives
 * in `__tests__/rls-null-semantics.test.ts`, the empty-group shapes (`{}`,
 * `{ AND: [] }`, `{ OR: [] }`, an `OR` holding `allowAll()`, `{ NOT: {} }`) in
 * `__tests__/rls-empty-shapes.test.ts`. Two known divergences remain, neither
 * of them about NULL:
 *
 * - `contains` is case-SENSITIVE in {@link matchesWhere} and case-insensitive in
 * SQL, which folds both sides (`instr(lower(…), lower(…))`). The forbid checks
 * read through {@link provesWhere}, and the `query()` filter through
 * {@link keepsWhere} under a `NOT`, which leave a case-only match undecided, so
 * no forbidden row survives a stricter comparison.
 *
 * A malformed group (`{ AND: "junk" }`) and a non-boolean `isNull` operand are refused with
 * `BAD_REQUEST` here and in the compiler alike, so neither reader can serve what the other denies.
 */
const matchesOperators = (field: string, documentValue: unknown, operators: Record<string, unknown>, foldCase: SqlRead = false): Ternary =>
    kleeneAnd(
        matchesEqualityOperators(field, documentValue, operators, foldCase),
        kleeneAnd(matchesMembershipOperators(field, documentValue, operators, foldCase), matchesOrderedOperators(field, documentValue, operators, foldCase)),
    );

/**
 * Evaluate one `AND`/`OR`/`NOT` combinator clause. `recurse` is the top-level
 * node evaluator (injected to dodge the mutual-reference ordering), so each
 * branch is itself a full `WhereInput`.
 */
const matchesCombinator = (
    document: Record<string, unknown>,
    key: "AND" | "NOT" | "OR",
    value: unknown,
    recurse: (document: Record<string, unknown>, where: WhereInput) => Ternary,
): Ternary => {
    if (key === "NOT") {
        if (!isPlainObject(value)) {
            throw new LunoraError("BAD_REQUEST", `\`NOT\` expects a predicate object, received ${describeOperand(value)}`);
        }

        return kleeneNot(recurse(document, value));
    }

    if (!Array.isArray(value)) {
        throw new LunoraError("BAD_REQUEST", `\`${key}\` expects a list of predicates, received ${describeOperand(value)}`);
    }

    // An empty AND constrains nothing; an OR over zero branches matches nothing
    // (the compiler emits a literal FALSE for it).
    let result: Ternary = key === "AND" ? TRUE : FALSE;

    for (const branch of value) {
        const branchResult = recurse(document, branch as WhereInput);

        result = key === "AND" ? kleeneAnd(result, branchResult) : kleeneOr(result, branchResult);
    }

    return result;
};

const isCombinatorKey = (key: string): key is "AND" | "NOT" | "OR" => key === "AND" || key === "OR" || key === "NOT";

const isOperatorBag = (value: unknown): value is Record<string, unknown> =>
    isPlainObject(value) && Object.keys(value).every((k) => (OPERATOR_KEYS as ReadonlyArray<string>).includes(k));

/**
 * Does `where` contain a relation-crossing predicate anywhere? The in-memory
 * {@link matchesWhere} evaluator has no `fetcher` and cannot resolve a relation
 * node, so a write policy carrying one must be rejected with a clear error
 * rather than silently denied (a non-relation key holding such a value can't be
 * distinguished from a real relation here, so we treat any relation-shaped node
 * as one — relation operator names don't collide with column-operator names).
 */
const containsRelationPredicate = (where: WhereInput): boolean =>
    Object.keys(where).some((key) => {
        const value = where[key];

        if (isCombinatorKey(key)) {
            if (key === "NOT") {
                return containsRelationPredicate((value ?? {}) as WhereInput);
            }

            return Array.isArray(value) && value.some((branch) => containsRelationPredicate((branch ?? {}) as WhereInput));
        }

        return isRelationPredicate(value);
    });

/**
 * A class instance whose own keys are all operators: the SQL compiler reads it as an operator bag,
 * this matcher (which takes only a plain object as one) as a value to compare with.
 */
const operatorsToSqlOnly = (value: unknown): boolean =>
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !isPlainObject(value) &&
    Object.keys(value).length > 0 &&
    Object.keys(value).every((key) => (OPERATOR_KEYS as ReadonlyArray<string>).includes(key));

/**
 * Where the SQL read and the query() wrapper read `where` differently, so no single row verdict
 * holds: an `AND` that is not a list (SQL drops it, the wrapper matches nothing), a field
 * compared with `{}` (SQL compares it as a value, the wrapper as an empty bag of operators), and
 * one compared with a class instance holding operator keys (the other way round).
 * A list-less `OR` matches nothing in both.
 */
const readersDisagree = (where: WhereInput): boolean =>
    Object.entries(where).some(([key, value]) => {
        if (value === undefined && isCombinatorKey(key)) {
            return false;
        }

        if (key === "AND" || key === "OR") {
            return Array.isArray(value) ? [...(value as unknown[])].some((branch) => readersDisagree((branch ?? {}) as WhereInput)) : key === "AND";
        }

        if (key !== "NOT") {
            return (isOperatorBag(value) && Object.keys(value).length === 0) || operatorsToSqlOnly(value);
        }

        return typeof value === "object" && value !== null && readersDisagree(value as WhereInput);
    });

/**
 * Does a relation predicate sit under a `NOT` anywhere in `where`? Only the store resolves one,
 * so a row check reads it as UNKNOWN, and under `NOT` that hides every row rather than the ones
 * the relation names.
 */
const negatesRelationPredicate = (where: WhereInput, negated = false): boolean =>
    Object.entries(where).some(([key, value]) => {
        if (key === "NOT") {
            return negatesRelationPredicate((value ?? {}) as WhereInput, true);
        }

        if (key === "AND" || key === "OR") {
            return Array.isArray(value) && value.some((branch) => negatesRelationPredicate((branch ?? {}) as WhereInput, negated));
        }

        return negated && isRelationPredicate(value);
    });

/**
 * How {@link evaluateWhere} reads a tree. `exact` compares strictly and cannot resolve a relation.
 * `proof` reads a relation predicate as UNKNOWN, so a TRUE result holds however the relations
 * resolve; such a predicate is read by SQL alone, so `contains` is then read case-insensitively,
 * and a pair only SQL's storage can compare (a boolean against 0 or 1 or in a column range, two
 * distinct objects) is UNKNOWN. `keep` is `exact` outside a `NOT` and `proof` under one, which
 * is how the fluent reader keeps a row: a grant compares as it always has, while a forbid's
 * negation keeps only the rows SQL surely keeps. `store` is `proof` for the shard store alone (see
 * {@link SqlRead}): where it and `keep` agree, the query() wrapper and the shard's SQL read agree.
 */
type Reading = "exact" | "keep" | "proof" | "store";

/** Fields both stores read from the row's own columns rather than its document; `id` is SQL's alias of `_id`. */
const SYSTEM_FIELDS: ReadonlyMap<string, string> = new Map([
    ["_creationTime", "_creationTime"],
    ["_id", "_id"],
    ["id", "_id"],
]);

/**
 * Whether `key` is a path through a column the `.global()` store keeps wire-encoded (an object
 * holding a bigint, bytes or a Date): SQL reads every path through that column as NULL, whatever
 * the decoded document holds there.
 */
const wireEncodedRoot = (document: Record<string, unknown>, key: string): boolean => {
    if (!isFieldPath(key)) {
        return false;
    }

    const root = document[rootOfFieldPath(key)];

    return root !== undefined && needsWireEncoding(root);
};

/**
 * A field as SQL reads it: a dotted key reads into an object column, a system field the row's own
 * column. `unreadable` when this row cannot show what SQL would read: a system field the writer has
 * not stamped yet (an insert's candidate has no id or creation time, though the stored row will),
 * or a path through a wire-encoded column.
 */
const readField = (document: Record<string, unknown>, key: string): { documentValue: unknown; unreadable: boolean } => {
    const systemField = SYSTEM_FIELDS.get(key);

    if (systemField === undefined) {
        return { documentValue: readFieldPath(document, key), unreadable: wireEncodedRoot(document, key) };
    }

    const documentValue = document[systemField];

    return { documentValue, unreadable: documentValue === undefined };
};

/** One field clause: an operator bag, or the equality shorthand. */
const matchesField = (key: string, documentValue: unknown, value: unknown, sqlRead: SqlRead): Ternary => {
    // SQL reads an empty object as a value to equal, not as an empty operator bag.
    if (isOperatorBag(value) && !(sqlRead && Object.keys(value).length === 0)) {
        return matchesOperators(key, documentValue, value, sqlRead);
    }

    // Equality shorthand: `{ role: "admin" }` is `{ role: { eq: "admin" } }`
    // and `{ role: null }` is `role IS NULL` — the compiler's `compileField`
    // reads both exactly that way.
    assertOperandDefined(key, "eq", value);

    return compareNullable(key, documentValue, value, true, sqlRead);
};

/**
 * One key of a `WhereInput` node, read as `reading` says. `recurse` is {@link evaluateWhere}, injected as
 * {@link matchesCombinator} takes it.
 */
const evaluateClause = (
    document: Record<string, unknown>,
    key: string,
    value: unknown,
    reading: Reading,
    recurse: (document: Record<string, unknown>, where: WhereInput, reading: Reading) => Ternary,
): Ternary => {
    const sqlRead: SqlRead = reading === "proof" ? "any" : reading === "store" && "store";

    if (isCombinatorKey(key)) {
        const branchReading = key === "NOT" && reading === "keep" ? "proof" : reading;

        return matchesCombinator(document, key, value, (branchDocument, branch) => recurse(branchDocument, branch, branchReading));
    }

    if (reading !== "exact" && isRelationPredicate(value)) {
        return UNKNOWN;
    }

    const { documentValue, unreadable } = readField(document, key);
    const clause = matchesField(key, documentValue, value, sqlRead);

    // The query() reader keeps a grant exact: it filters the decoded row, which shows the field.
    return (reading === "proof" || reading === "store") && unreadable ? UNKNOWN : clause;
};

/**
 * Evaluate one `WhereInput` node to a {@link Ternary}. Every key is a clause and
 * the clauses are ANDed, which is what the compiler's `compileNode` does.
 */
const evaluateWhere = (document: Record<string, unknown>, where: WhereInput, reading: Reading = "exact"): Ternary => {
    let result: Ternary = TRUE;

    for (const key of Object.keys(where)) {
        // An `undefined` AND/OR/NOT is an absent key (JSON drops it too): no constraint.
        if (where[key] === undefined && isCombinatorKey(key)) {
            continue;
        }

        result = kleeneAnd(result, evaluateClause(document, key, where[key], reading, evaluateWhere));
    }

    return result;
};

/**
 * JS-side `WhereInput` evaluator. Used by the legacy `query()` wrapper to
 * push read predicates down as `.filter()`, and by `./middleware`'s
 * `evaluateWrite` to gate write policies whose `when` returns a `WhereInput`
 * against the candidate row (insert) or pre-write row (update/delete). It
 * supports the same operator set as the SQL compiler (`eq`, `ne`, `in`,
 * `notIn`, `lt`, `lte`, `gt`, `gte`, `isNull`, `contains`) plus `AND`/`OR`/`NOT`
 * composition. The full compiler stays the single source of truth for SQL-bound
 * predicates; this evaluator is a deliberate parallel for the in-memory path.
 *
 * **This is the one place UNKNOWN collapses**, and it collapses the way a
 * `WHERE` clause does: only TRUE keeps the row. Everything below returns a
 * {@link Ternary} so that a `NOT` deeper in the tree negates three values
 * instead of two — see {@link UNKNOWN} for what the boolean version admitted.
 */
const matchesWhere = (document: Record<string, unknown>, where: WhereInput): boolean => evaluateWhere(document, where) === TRUE;

/**
 * `true` when `document` matches `where` whatever its relation predicates
 * resolve to. Lets a read explanation grant a row a column branch already
 * proves, without resolving the relation branches beside it.
 */
const provesWhere = (document: Record<string, unknown>, where: WhereInput): boolean => evaluateWhere(document, where, "proof") === TRUE;

/** Whether the fluent `query()` reader keeps `document`: grants compare exactly, a negated branch must be proven (see {@link Reading}). */
const keepsWhere = (document: Record<string, unknown>, where: WhereInput): boolean => evaluateWhere(document, where, "keep") === TRUE;

/** The mirror of {@link provesWhere}: the column branches alone rule the row out, whatever the relations resolve to. */
const refutesWhere = (document: Record<string, unknown>, where: WhereInput): boolean => evaluateWhere(document, where, "proof") === FALSE;

/**
 * `true` when the query() wrapper's reader ({@link keepsWhere}) and the SQL read are sure to agree on
 * `document`: the SQL reading leaves open only what it cannot be sure of (a case-folded `contains`, a
 * value compared in its stored form), so a verdict it shares with the wrapper, an UNKNOWN from a NULL
 * cell included, holds for both.
 */
const readersAgree = (document: Record<string, unknown>, where: WhereInput): boolean =>
    evaluateWhere(document, where, "keep") === evaluateWhere(document, where, "store");

/**
 * Refuse a malformed `AND`/`OR`/`NOT` anywhere in a predicate: a group that is not a list of
 * predicates, or a `NOT` that is not a predicate. Walks only the combinators, so it costs one pass
 * over the tree's shape and never reads a field operand.
 */
const assertBranchesShape = (value: unknown, path: string): void => {
    if (!Array.isArray(value)) {
        throw new LunoraError("BAD_REQUEST", `\`${path}\` expects a list of predicates, received ${describeOperand(value)}`);
    }

    for (const branch of value as unknown[]) {
        if (!isPlainObject(branch)) {
            throw new LunoraError("BAD_REQUEST", `\`${path}\` holds a branch that is not a predicate object (${describeOperand(branch)})`);
        }

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with assertWhereShape
        assertWhereShape(branch, `${path}.`);
    }
};

const assertWhereShape = (where: Record<string, unknown>, path = ""): void => {
    for (const [key, value] of Object.entries(where)) {
        if (value === undefined && isCombinatorKey(key)) {
            continue;
        }

        if (key === "NOT") {
            if (!isPlainObject(value)) {
                throw new LunoraError("BAD_REQUEST", `\`${path}NOT\` expects a predicate object, received ${describeOperand(value)}`);
            }

            assertWhereShape(value, `${path}NOT.`);
        } else if (key === "AND" || key === "OR") {
            assertBranchesShape(value, `${path}${key}`);
        }
    }
};

export {
    assertWhereShape,
    containsRelationPredicate,
    isOperatorBag,
    keepsWhere,
    matchesWhere,
    negatesRelationPredicate,
    provesWhere,
    readersAgree,
    readersDisagree,
    refutesWhere,
};
