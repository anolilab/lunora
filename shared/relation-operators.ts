/**
 * The Prisma-style relation operator names, and the shape test that recognises a
 * relation node in a `where` tree.
 *
 * Lives here rather than in a package because three unrelated call sites need
 * it and none of them may depend on the others: the engine's predicate compiler
 * (`@lunora/shard-engine`), the RLS write-policy check and the mask where-scope
 * guard (both `@lunora/server`, which does not depend on the engine). Each had
 * grown its own copy of the same five names.
 *
 * That mattered because the copies are not equivalent in consequence. The mask
 * guard uses this to decide whether to DESCEND into a node; a name it does not
 * know is a node it walks straight past, which reopens the value oracle that
 * guard exists to close — silently, on the new operator only, with every
 * existing test still green. Adding a sixth operator has to be a one-line data
 * change, and this is the one line.
 */

/** The five relation operators. `@lunora/shard-engine` keys its per-operator metadata off this set, so the two cannot drift. */
const RELATION_OPERATOR_KEYS = ["every", "is", "isNot", "none", "some"] as const;

/** One of {@link RELATION_OPERATOR_KEYS}. */
type RelationOperator = (typeof RELATION_OPERATOR_KEYS)[number];

const RELATION_OPERATOR_SET: ReadonlySet<string> = new Set<string>(RELATION_OPERATOR_KEYS);

/**
 * A value is a relation predicate when it is a non-empty plain (non-array,
 * non-null) object whose EVERY key is a relation operator.
 *
 * "All keys known" is the same disambiguation the column-operator compiler
 * uses, and it is what keeps a column legitimately named `is` or `some` holding
 * an ordinary filter from being mistaken for a relation node. Structural on
 * purpose: the two `@lunora/server` callers hold no relation map, and a relation
 * node is identifiable by shape alone because the operator names do not collide
 * with the column-operator names (`eq`/`in`/`lt`/…).
 */
const isRelationPredicate = (value: unknown): value is Record<string, unknown> => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return false;
    }

    const keys = Object.keys(value);

    return keys.length > 0 && keys.every((key) => RELATION_OPERATOR_SET.has(key));
};

/**
 * Marks a relation predicate node the read filter must NOT narrow: the node is resolved over every child row, not
 * only the rows the caller can read. A read `forbid` is built this way, because a forbid that hides a document for
 * a flagged comment must hold whoever wrote the comment. It is an own, enumerable symbol property rather than a
 * key, so it never reaches SQL, JSON or a column check, and a `where` arriving as JSON cannot carry it. It is a
 * registry symbol, so the policy layer and the engine agree on it without importing each other.
 */
const UNFILTERED_RELATION_SCOPE: unique symbol = Symbol.for("lunora.where.unfiltered-relation-scope");

/**
 * The field that carries {@link UNFILTERED_RELATION_SCOPE} across a JSON hop, where a symbol cannot go. It sits beside
 * the operators, so the node stops being a relation predicate and an engine that meets it anywhere else reads
 * `{ some: …, [key]: true }` as a column filter with an unknown operator, which it refuses. Only the reserved relation
 * fan-out restores it, on a body that is the caller's own trusted policy.
 */
const UNFILTERED_SCOPE_WIRE_KEY = "$lunoraUnfilteredScope";

const isPlainObject = (value: unknown): value is Record<PropertyKey, unknown> => {
    if (value === null || typeof value !== "object") {
        return false;
    }

    const prototype = Object.getPrototypeOf(value) as unknown;

    return prototype === Object.prototype || prototype === null;
};

const mapTree = (value: unknown, visit: (node: Record<PropertyKey, unknown>) => Record<PropertyKey, unknown>): unknown => {
    if (Array.isArray(value)) {
        return value.map((item) => mapTree(item, visit));
    }

    if (!isPlainObject(value)) {
        return value;
    }

    const copy: Record<PropertyKey, unknown> = {};

    for (const [key, nested] of Object.entries(value)) {
        copy[key] = mapTree(nested, visit);
    }

    // A symbol key is own and enumerable but invisible to `Object.entries`.
    if (Object.hasOwn(value, UNFILTERED_RELATION_SCOPE)) {
        copy[UNFILTERED_RELATION_SCOPE] = value[UNFILTERED_RELATION_SCOPE];
    }

    return visit(copy);
};

/** Turn each symbol-marked node of a policy tree into the explicit field, on a copy, for a body that is about to be JSON. */
const encodeUnfilteredScope = <T>(tree: T): T =>
    mapTree(tree, (node) => {
        if (node[UNFILTERED_RELATION_SCOPE] === true) {
            delete node[UNFILTERED_RELATION_SCOPE];
            node[UNFILTERED_SCOPE_WIRE_KEY] = true;
        }

        return node;
    }) as T;

/**
 * Restore the symbol from the explicit field. Call it only on a body that is the caller's trusted policy (the reserved
 * relation fan-out): anywhere else the field must stay inert, or a client `where` could ask for an unfiltered scope.
 */
const decodeUnfilteredScope = <T>(tree: T): T =>
    mapTree(tree, (node) => {
        if (node[UNFILTERED_SCOPE_WIRE_KEY] === true) {
            delete node[UNFILTERED_SCOPE_WIRE_KEY];
            node[UNFILTERED_RELATION_SCOPE] = true;
        }

        return node;
    }) as T;

export {
    decodeUnfilteredScope,
    encodeUnfilteredScope,
    isRelationPredicate,
    RELATION_OPERATOR_KEYS,
    RELATION_OPERATOR_SET,
    type RelationOperator,
    UNFILTERED_RELATION_SCOPE,
    UNFILTERED_SCOPE_WIRE_KEY,
};
