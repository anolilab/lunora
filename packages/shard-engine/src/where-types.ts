/**
 * The structural `where`-tree types shared across the DO ORM, plus the reserved
 * relation-EXISTS marker key.
 *
 * The string `compileWhere` that once lived here is gone — both ORM cores
 * (`@lunora/sql-store`'s global store and `@lunora/do`'s JSON-blob store) now
 * build every `WHERE` through the single drizzle compiler `compileWhereSql`
 * (`where-sql.ts`). What remains is the small set of types that compiler and its
 * callers walk: the {@link WhereInput} tree, the per-field {@link FieldOperators}
 * shape, and the {@link RELATION_EXISTS_KEY} marker the relation push-down emits.
 */

/**
 * Marks an operator object as a keyset seek: its ranges over a path compare across JSON types, in the engine's own
 * order, instead of being bracketed to the operand's type. A seek continues the `ORDER BY` that produced the cursor,
 * which sorts every type of a path together, so a bracketed seek would skip the rows of other types and the next page
 * could never reach them. A symbol rather than an operator key: it is not part of the filter vocabulary, so no user
 * `where` can set it and no operator list has to know it.
 */
const SEEK_RANGE: unique symbol = Symbol("lunora.seekRange");

/**
 * Reserved `WhereInput` key carrying a correlated-EXISTS marker (the relation
 * push-down). The semijoin pre-resolver emits it for a co-located relation node;
 * `compileWhereSql`'s `relationExists` hook compiles it into `[NOT] EXISTS (...)`.
 *
 * A symbol rather than a string key, for the same reason as {@link SEEK_RANGE}: the
 * marker names the table it reads and the columns it joins on, and the hook compiles
 * that payload with no read policy, soft-delete scope or `rls("required")` gate, so a
 * node a caller could build from JSON would read any table. A symbol cannot be written
 * in JSON, so only the resolver can create one. It is deliberately not `Symbol.for`: a
 * second bundle copy would not share it, and a marker built by one copy is compiled
 * by the same copy within one statement.
 */
const RELATION_EXISTS_KEY: unique symbol = Symbol("lunora.relationExists");

/**
 * The string key the marker used to carry. No caller `where` may hold it: the compiler
 * refuses it with `BAD_REQUEST` rather than read it as a column named like that.
 */
const FORGED_RELATION_EXISTS_FIELD = "__relationExists";

/**
 * Comparison operators applicable to a single field. Absent keys are skipped;
 * a value whose every own key is one of these is treated as an operator object,
 * anything else as an equality literal.
 */
interface FieldOperators {
    contains?: string;

    eq?: unknown;
    gt?: unknown;
    gte?: unknown;
    in?: unknown[];
    isNull?: boolean;
    lt?: unknown;
    lte?: unknown;
    ne?: unknown;
    notIn?: unknown[];
}

/**
 * Structural runtime shape of the `where` argument. The codegen facade layers a
 * table-typed `Where<Doc>` on top; this is the untyped surface the compiler
 * walks. A non-structural key is a field whose value is either a literal
 * (equality shorthand) or a {@link FieldOperators} object.
 */
interface WhereInput {
    [field: string]: unknown;
    AND?: WhereInput[];
    NOT?: WhereInput;
    OR?: WhereInput[];
    /** Set only by the relation push-down resolver; see {@link RELATION_EXISTS_KEY}. */
    [RELATION_EXISTS_KEY]?: unknown;
}

export { FORGED_RELATION_EXISTS_FIELD, RELATION_EXISTS_KEY, SEEK_RANGE };
export type { FieldOperators, WhereInput };
