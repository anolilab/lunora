/**
 * Relation-crossing `where` predicates — the semijoin pre-resolver shared by
 * both ORM dialects (DO SQLite + D1).
 *
 * The flat `WhereInput` compiler (`compileWhereSql`) only knows about a table's
 * own columns. To let a query (or an RLS policy) filter a *parent* table by a
 * condition on a *related* table — Prisma-style `{ author: { is: W } }` /
 * `{ posts: { some: W } }` — we rewrite each relation node into a flat column
 * predicate **before** the SQL is compiled:
 *
 * 1. Run the child query via the injected `fetcher` (the same backend-routed
 * reader `resolveWith` uses, so the child read honours its own RLS via
 * `relationBaseWhere` and routes correctly across DO ↔ D1).
 * 2. Project the join key off the matched child rows.
 * 3. Rewrite the relation node into a flat `in`/`notIn` clause on the join
 * field — which the compiler already handles, including the empty-set sentinels
 * (`in []` → `0 = 1`, `notIn []` → `1 = 1`).
 *
 * This is a *semijoin via `IN`*, the same batched-fetch idiom `resolveWith`
 * uses, pointed the other way. It is universal — it works for cross-backend and
 * cross-shard relations where a single correlated `EXISTS` subquery (which can
 * only span one SQLite database) is impossible. A same-shard `EXISTS` fast path
 * can be layered on top later; the pushability decision lives in `ctx-db.ts`.
 *
 * The resolver is pure with respect to its input tree (it returns a fresh tree,
 * never mutates) and recurses for both nested boolean groups and multi-hop
 * relation predicates (`{ posts: { some: { author: { is: W } } } }` resolves
 * inside-out).
 */

import { LunoraError } from "@lunora/errors";

import type { RelationOperator } from "../../../shared/relation-operators";
import { isRelationPredicate as isSharedRelationPredicate, RELATION_OPERATOR_SET, UNFILTERED_RELATION_SCOPE } from "../../../shared/relation-operators";
import { mergeWhere } from "./aggregates";
import { isMemoryTable } from "./ctx-db-memory";
import {
    buildSeekBeforeWhere,
    buildSeekWhere,
    decodeCursor,
    encodeCursor,
    equalityPinnedFields,
    normalizeOrderKeys,
    softDeleteScope,
    uniqueIndexFields,
} from "./query-args";
import { distinctValues } from "./relations";
import type {
    KeyedRelationDefinitionLike,
    OrderKey,
    QueryArgs,
    QueryPage,
    RelationDefinitionLike,
    TableDefinitionLike,
    ThroughRelationDefinitionLike,
} from "./schema-types";
import { assertNoForgedRelationMarker } from "./where-sql";
import type { WhereInput } from "./where-types";
import { RELATION_EXISTS_KEY } from "./where-types";

/**
 * Single source of truth for the Prisma-style relation operators. Both the
 * semijoin reduction ({@link compileOperator}) and the EXISTS push-down
 * ({@link buildExistsMarker}) derive their entire truth table from this map, so
 * adding a 6th operator is a one-line data change rather than edits scattered
 * across two switch sites, the cardinality guard, and three operator sets.
 *
 * - `kind` — the relation cardinality the operator requires (`is`/`isNot` are
 * to-one; `some`/`none`/`every` are to-many). Drives {@link assertCardinality}.
 * - `negated` — the membership test is inverted: the flat clause uses `notIn`
 * (vs `in`) and the EXISTS marker emits `NOT EXISTS` (vs `EXISTS`).
 * - `negateChild` — run the child query with the predicate negated (`every` ≡
 * "no child matches NOT W").
 * - `nullDisjunct` — the semijoin must add an explicit `isNull` disjunct so an
 * absent to-one relation (null FK) matches (`isNot`). The EXISTS path needs no
 * such disjunct — `NOT EXISTS` over an absent FK is naturally true.
 *
 * The projected/clause join columns are not per-operator: they follow purely
 * from the relation's cardinality (see {@link joinColumns}).
 */
interface RelationOperatorMeta {
    kind: RelationDefinitionLike["kind"];
    negateChild?: boolean;
    negated: boolean;
    nullDisjunct?: boolean;
}

// `Record<RelationOperator, …>` deliberately, not `Record<string, …>`: the names
// live in `shared/relation-operators.ts` because `@lunora/server` needs the same
// set and cannot depend on this package. Keying the meta map off that union is
// what makes them one fact — add a sixth name there without a row here and this
// file stops compiling, rather than the server's guards silently walking past it.
const RELATION_OPERATOR_META: Record<RelationOperator, RelationOperatorMeta> = {
    every: { kind: "many", negateChild: true, negated: true },
    is: { kind: "one", negated: false },
    isNot: { kind: "one", negated: true, nullDisjunct: true },
    none: { kind: "many", negated: true },
    some: { kind: "many", negated: false },
};

/** Narrow an arbitrary key to a relation operator, so the union-keyed meta map can be indexed with it. */
const asRelationOperator = (operator: string): RelationOperator | undefined =>
    RELATION_OPERATOR_SET.has(operator) ? (operator as RelationOperator) : undefined;

/** Look up an operator's meta row, throwing on an unknown operator. */
const requireOperatorMeta = (operator: string): RelationOperatorMeta => {
    const key = asRelationOperator(operator);
    const meta = key === undefined ? undefined : RELATION_OPERATOR_META[key];

    if (!meta) {
        throw new LunoraError("INTERNAL", `unknown relation operator "${operator}"`);
    }

    return meta;
};

/**
 * The two join columns a relation predicate touches, derived from cardinality:
 * - **clause** — the *parent* column the rewritten flat clause / EXISTS
 * correlation constrains. to-one: the parent's FK (`field`); to-many: the
 * parent's referenced column (`references`).
 * - **project** — the *child* column whose distinct values the semijoin reads
 * off matched rows. Always the mirror of `clause`.
 */
const joinColumns = (relation: KeyedRelationDefinitionLike): { clause: string; project: string } =>
    relation.kind === "one" ? { clause: relation.field, project: relation.references } : { clause: relation.references, project: relation.field };

/**
 * Default cap on the number of join keys a single relation predicate may pull
 * back. A broad `some: {}` over a large child table would otherwise build an
 * unbounded `IN (...)`; past the cap we fail **closed** (a clear error) rather
 * than silently truncating, which would under- or over-match. The same-shard
 * `EXISTS` fast path (Phase 2) is the real fix for genuinely large sets.
 */
const DEFAULT_MAX_RELATION_KEYS = 5000;

/**
 * Marker node payload for a pushed-down correlated EXISTS. Emitted under the
 * reserved `RELATION_EXISTS_KEY` in place of a semijoin rewrite when the dialect
 * reports the relation as co-located (same SQLite DB). The compiler's
 * `relationExists` strategy hook turns it into `[NOT] EXISTS (...)`; this module
 * stays storage-blind and only assembles the (RLS-merged, recursively resolved)
 * child predicate plus the correlation metadata the SQL layer needs.
 */
interface RelationExistsMarker {
    /** Child predicate compiled inside the subquery: RLS base AND (W | NOT W). */
    childWhere: WhereInput;
    /** `true` → `NOT EXISTS` (none/isNot/every); `false` → `EXISTS` (some/is). */
    negated: boolean;
    /** Table the outer `where` reads — the correlation's parent side. */
    parentTable: string;
    /** The relation crossed, carrying kind + join columns. */
    relation: KeyedRelationDefinitionLike;
}

/**
 * How an EXISTS-pushable relation node is resolved.
 *
 * - `"auto"` (default) — **cost-based**: resolve via the cheaper semijoin first
 * and only escalate a node to the correlated EXISTS when its child key set
 * overflows {@link DEFAULT_MAX_RELATION_KEYS}. Benchmarks put the semijoin at
 * 2.5–13× the throughput of the push-down on the JSON-blob path (an indexed
 * flat `IN (...)` vs a per-row correlated subquery), so EXISTS earns its keep on
 * exactly one axis — it has no key cap. `"auto"` spends the cheap path on the
 * common small/indexed set and reserves the pricier-but-unbounded push-down for
 * the genuinely large set that would otherwise fail closed.
 * - `"always"` — push every pushable node inline regardless of size (the old
 * Phase 2 default; kept for EXISTS-path test coverage and benchmarking).
 * - A relation is only ever a push candidate when {@link
 * ResolveRelationPredicatesOptions.canPushExists} reports it co-located; absent
 * that gate every node takes the semijoin and a cap overflow fails closed.
 */
type ExistsPushMode = "always" | "auto";

interface ResolveRelationPredicatesOptions {
    /**
     * Phase 2 push-down gate. When supplied and it returns `true` for a
     * relation, that relation node is *eligible* for a correlated-EXISTS marker
     * (compiled inline by the SQL layer) instead of a semijoin child fetch —
     * subject to {@link ExistsPushMode}. Returning `false` (or omitting the
     * gate) pins the universal semijoin path. The DO dialect gates on
     * parent+child co-location in one SQLite DB; D1 omits it (cross-backend, no
     * shared subquery scope).
     */
    canPushExists?: (relation: KeyedRelationDefinitionLike) => boolean;
    /** Push-eligible-node policy (see {@link ExistsPushMode}). Defaults to `"auto"`. */
    existsPushMode?: ExistsPushMode;
    /** Backend-routed child reader — `resolveWith`'s `fetcher` (a DO/D1 `findMany`). */
    fetcher: (tableName: string, args: QueryArgs) => Promise<QueryPage>;
    /** Override the {@link DEFAULT_MAX_RELATION_KEYS} fail-closed cap. */
    maxRelationKeys?: number;
    /** Per-target-table RLS read filter, applied to each child fetch (see `QueryArgs.relationBaseWhere`). */
    relationBaseWhere?: (table: string) => undefined | WhereInput;
    schema: { readonly tables: Record<string, TableDefinitionLike> };
    /** The table the top-level `where` is read against. */
    tableName: string;
}

/** Internal threaded context (everything but the per-call `tableName`). */
interface ResolveContext {
    canPushExists?: (relation: KeyedRelationDefinitionLike) => boolean;
    existsPushMode: ExistsPushMode;
    fetcher: (tableName: string, args: QueryArgs) => Promise<QueryPage>;
    maxRelationKeys: number;
    relationBaseWhere?: (table: string) => undefined | WhereInput;
    schema: { readonly tables: Record<string, TableDefinitionLike> };
}

/**
 * Sentinel returned by {@link projectChildKeys}/{@link compileOperator} when the
 * child key set exceeds the cap *and* an EXISTS escalation is available — the
 * caller swaps the semijoin for a push-down marker instead of failing closed.
 */
const KEY_OVERFLOW = Symbol("relation-key-overflow");

/** Normalize an `AND`/`OR` branch value into a list of non-null sub-trees. */
const branchesOf = (value: unknown): WhereInput[] => (Array.isArray(value) ? value.map((branch) => (branch ?? {}) as WhereInput) : []);

/** Conjoin per-key clauses without risking key collisions on the merged object. */
const combineAnd = (clauses: WhereInput[]): WhereInput => {
    if (clauses.length === 1) {
        const [only] = clauses;

        return only ?? {};
    }

    return clauses.length === 0 ? {} : { AND: clauses };
};

/**
 * A value is a relation predicate when it is a plain (non-array, non-null)
 * object whose every key is a known relation operator — mirrors the compiler's
 * `isOperatorObject` "all keys known" disambiguation so a relation-named key
 * holding an ordinary literal/filter is left untouched.
 */
const isRelationPredicate = (value: unknown): value is Record<string, WhereInput> => isSharedRelationPredicate(value);

/**
 * Cheap synchronous scan: does `where` contain any relation predicate for
 * `tableName`? Lets the common no-relation read skip the rebuild entirely (and
 * issue zero extra queries). A child-table predicate is always nested under a
 * parent relation key, so checking the current table's `relationMap` at each
 * boolean level is sufficient.
 */
const containsRelationPredicate = (where: WhereInput, schema: ResolveContext["schema"], tableName: string): boolean => {
    const relationMap = schema.tables[tableName]?.relationMap ?? {};

    return Object.keys(where).some((key) => {
        const value = where[key];

        if (key === "AND" || key === "OR") {
            return branchesOf(value).some((branch) => containsRelationPredicate(branch, schema, tableName));
        }

        if (key === "NOT") {
            return containsRelationPredicate((value ?? {}) as WhereInput, schema, tableName);
        }

        return Boolean(relationMap[key]) && isRelationPredicate(value);
    });
};

/** The tables a relation predicate reads: its target, and a many-to-many's join table. */
const relationTargets = (relation: RelationDefinitionLike): string[] =>
    relation.through === undefined ? [relation.table] : [relation.table, relation.through.table];

/**
 * Every table resolving `where` against `tableName` reads: each relation target
 * (and a many-to-many's join table), descending into the operator's nested where
 * and into the read policy `relationBaseWhere` applies to each table reached,
 * since that policy may cross relations of its own. A backend that resolves the
 * predicate on its own (the D1 writer) reports none of these reads, so its
 * caller records them as dependencies from this list.
 */
const relationPredicateTables = (
    where: WhereInput | undefined,
    schema: ResolveContext["schema"],
    tableName: string,
    relationBaseWhere: ((table: string) => undefined | WhereInput) | undefined,
    reached: Set<string> = new Set(),
): Set<string> => {
    const relationMap = schema.tables[tableName]?.relationMap ?? {};

    for (const [key, value] of Object.entries(where ?? {})) {
        const relation = relationMap[key];
        const branches = key === "NOT" ? [(value ?? {}) as WhereInput] : branchesOf(value);

        if (key === "AND" || key === "OR" || key === "NOT") {
            branches.forEach((branch) => relationPredicateTables(branch, schema, tableName, relationBaseWhere, reached));
        } else if (relation && isRelationPredicate(value)) {
            // A table already reached has had its policy walked; skipping it also ends a policy cycle.
            // An unfiltered node reads every child row, so it expands no read policy.
            const filter = Object.hasOwn(value, UNFILTERED_RELATION_SCOPE) ? undefined : relationBaseWhere;

            relationTargets(relation)
                .filter((table) => !reached.has(table))
                .forEach((table) => {
                    reached.add(table);
                    relationPredicateTables(filter?.(table), schema, table, filter, reached);
                });
            Object.values(value).forEach((nested) => relationPredicateTables(nested, schema, relation.table, filter, reached));
        }
    }

    return reached;
};

/**
 * Refuse a read whose relation predicates reach a table's read policy again while that policy is
 * being expanded: a policy that follows a relation back to its own table (or two policies that
 * name each other's tables). Each child fetch applies its table's policy and resolves it afresh,
 * so such a cycle never ends; it ran the isolate out of memory instead of failing the read.
 * `expanding` holds the tables whose policies the walk is inside of.
 */
const assertAcyclicReadPolicies = (
    where: WhereInput | undefined,
    schema: ResolveContext["schema"],
    tableName: string,
    relationBaseWhere: (table: string) => undefined | WhereInput,
    expanding: ReadonlySet<string> = new Set(),
): void => {
    const relationMap = schema.tables[tableName]?.relationMap ?? {};

    for (const [key, value] of Object.entries(where ?? {})) {
        const relation = relationMap[key];

        if (key === "AND" || key === "OR" || key === "NOT") {
            for (const branch of key === "NOT" ? [(value ?? {}) as WhereInput] : branchesOf(value)) {
                assertAcyclicReadPolicies(branch, schema, tableName, relationBaseWhere, expanding);
            }
        } else if (relation && isRelationPredicate(value)) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a relation node's policy and nested where are walked in turn
            assertAcyclicRelation(relation, value, schema, relationBaseWhere, expanding);
        }
    }
};

/** One relation node of {@link assertAcyclicReadPolicies}: each target's policy, then the node's own nested where. */
const assertAcyclicRelation = (
    relation: RelationDefinitionLike,
    predicate: Record<string, WhereInput>,
    schema: ResolveContext["schema"],
    relationBaseWhere: (table: string) => undefined | WhereInput,
    expanding: ReadonlySet<string>,
): void => {
    // An unfiltered node reads every child row, so it expands no read policy and cannot cycle through one.
    if (Object.hasOwn(predicate, UNFILTERED_RELATION_SCOPE)) {
        return;
    }

    for (const table of relationTargets(relation)) {
        if (expanding.has(table)) {
            throw new LunoraError(
                "INTERNAL",
                `the read policy on "${table}" reaches "${table}" again through its relation predicates; a policy cycle cannot be resolved — break it with a column check`,
            );
        }

        assertAcyclicReadPolicies(relationBaseWhere(table), schema, table, relationBaseWhere, new Set([...expanding, table]));
    }

    for (const nested of Object.values(predicate)) {
        assertAcyclicReadPolicies(nested, schema, relation.table, relationBaseWhere, expanding);
    }
};

/**
 * Reject a relation-crossing predicate on a path that compiles `where` directly
 * (aggregate / count / groupBy / rank) instead of resolving it. Such a node
 * would otherwise silently mis-compile as an ordinary column comparison and
 * return a confusing empty/wrong result — a fail-**open** RLS hazard when the
 * predicate arrives via an injected read policy. Shared by both dialects so the
 * DO and D1 backends can't drift on which ops are guarded.
 */
const assertFlatPredicate = (where: WhereInput | undefined, schema: ResolveContext["schema"], tableName: string, op: string): void => {
    if (where && containsRelationPredicate(where, schema, tableName)) {
        throw new LunoraError("INTERNAL", `relation-crossing predicates are not supported in ${op}() — use them in findMany/findFirst or an RLS read policy`);
    }
};

/**
 * Run the child query and return the distinct values of `projectField` off the
 * matched rows. The child `where` is itself pre-resolved (multi-hop) and the
 * child's RLS read filter rides `baseWhere`, so an unreadable child row never
 * contributes a key — relation predicates are fail-closed by construction.
 */
const readChildKeys = async (
    relation: Pick<RelationDefinitionLike, "table">,
    childWhere: WhereInput,
    projectField: string,
    context: ResolveContext,
): Promise<unknown[]> => {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a child predicate may itself cross relations (multi-hop)
    const resolvedChildWhere = await resolveForTable(childWhere, relation.table, context);
    const { page } = await context.fetcher(relation.table, {
        baseWhere: context.relationBaseWhere?.(relation.table),
        relationBaseWhere: context.relationBaseWhere,
        where: resolvedChildWhere,
    });

    return distinctValues(page, projectField);
};

/** Fail closed rather than truncate the `IN (...)` and silently mis-match. */
const failOverKeyCap = (relation: Pick<RelationDefinitionLike, "table">, count: number, context: ResolveContext): never => {
    throw new LunoraError(
        "INTERNAL",
        `relation predicate on "${relation.table}" matched ${String(count)} rows, exceeding the ${String(context.maxRelationKeys)}-key limit; narrow the predicate (a same-shard EXISTS push-down lifts this cap)`,
    );
};

/**
 * Fail closed on a many-to-many hop. The count is of DISTINCT keys, not rows, and the walk stops at the first page
 * that crosses the cap, so the number is a lower bound. A through hop never escalates to EXISTS, so no hint is offered.
 */
const failOverDistinctKeyCap = (relation: Pick<RelationDefinitionLike, "table">, count: number, context: ResolveContext): never => {
    throw new LunoraError(
        "INTERNAL",
        `relation predicate on "${relation.table}" matched at least ${String(count)} distinct keys, exceeding the ${String(context.maxRelationKeys)}-key limit; narrow the predicate`,
    );
};

const projectChildKeys = async (
    relation: Pick<RelationDefinitionLike, "table">,
    childWhere: WhereInput,
    projectField: string,
    context: ResolveContext,
    escalatable: boolean,
): Promise<typeof KEY_OVERFLOW | unknown[]> => {
    const keys = await readChildKeys(relation, childWhere, projectField, context);

    if (keys.length <= context.maxRelationKeys) {
        return keys;
    }

    // A co-located relation can escape the cap via the (unbounded) EXISTS
    // push-down — signal the overflow so the caller escalates. Otherwise
    // (cross-backend/cross-shard) there is no subquery to fall back to.
    return escalatable ? KEY_OVERFLOW : failOverKeyCap(relation, keys.length, context);
};

/**
 * Read the distinct keys of a hop that never escalates to EXISTS, as both hops of a many-to-many predicate. The walk is
 * keyset-paged in pages of `maxRelationKeys + 1` rows and fails closed once the DISTINCT keys pass the cap. The cap
 * counts owners, not join rows, so a join table with many rows per owner still resolves, and only one page plus the
 * key set is held at a time. The walk ends only on a final page: a page larger than the limit it asked for, or a
 * non-final page with no advancing cursor, is refused rather than trusted, because stopping short would under-match
 * `some` and over-match `none`/`every`. The row walk is paged because `QueryArgs` has no DISTINCT projection.
 */
const projectBoundedKeys = async (
    relation: Pick<RelationDefinitionLike, "table">,
    childWhere: WhereInput,
    projectField: string,
    context: ResolveContext,
): Promise<unknown[]> => {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a child predicate may itself cross relations (multi-hop)
    const resolvedChildWhere = await resolveForTable(childWhere, relation.table, context);
    const pageLimit = context.maxRelationKeys + 1;
    const keys = new Set<unknown>();
    let cursor: string | undefined;

    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- keyset pagination: each page's cursor comes from the previous page
        const result = await context.fetcher(relation.table, {
            baseWhere: context.relationBaseWhere?.(relation.table),
            // Default order: creation time with the `id` tiebreak, which makes the cursor total.
            cursor,
            limit: pageLimit,
            relationBaseWhere: context.relationBaseWhere,
            where: resolvedChildWhere,
        });

        if (result.page.length > pageLimit) {
            throw new LunoraError(
                "INTERNAL",
                `relation predicate on "${relation.table}" read ${String(result.page.length)} rows for a page of at most ${String(pageLimit)}; the fetcher did not honour the page limit`,
            );
        }

        for (const key of distinctValues(result.page, projectField)) {
            keys.add(key);
        }

        if (keys.size > context.maxRelationKeys) {
            failOverDistinctKeyCap(relation, keys.size, context);
        }

        if (result.isDone) {
            return [...keys];
        }

        if (typeof result.continueCursor !== "string") {
            throw new LunoraError("INTERNAL", `relation predicate on "${relation.table}" returned a page that is not final but has no cursor to continue from`);
        }

        if (result.continueCursor === cursor) {
            throw new LunoraError("INTERNAL", `relation predicate on "${relation.table}" paged with a cursor that did not advance`);
        }

        cursor = result.continueCursor;
    }
};

/**
 * Compile one relation operator into the equivalent flat `WhereInput` clause,
 * deriving the entire truth table from {@link RELATION_OPERATOR_META}:
 *
 * `negateChild` (`every`) runs the child query under `{ NOT: W }`, so the
 * projected keys are the *violating* rows. Children the caller can't read are
 * excluded by `relationBaseWhere` — so `every` means "every *readable* child
 * matches W" (a deliberate RLS-respecting divergence). An empty violating set
 * ⇒ `notIn []` ⇒ all parents, preserving vacuous truth for childless parents.
 *
 * `negated: false` (`is`/`some`) ⇒ `{ clause: { in: keys } }`, ANDed with `clause IS NOT NULL` when
 * `keys` is non-empty, so a null parent FK is false rather than unknown and stays false under a `NOT`.
 *
 * `negated: true` + `nullDisjunct` (`isNot`) adds the explicit `isNull`
 * disjunct: SQLite `NULL NOT IN (...)` is NULL (excluded), but `isNot` must
 * match a row with no related record. `negated: true` without it
 * (`none`/`every`) ⇒ a bare `notIn`.
 */
const compileOperator = async (
    operator: string,
    relation: KeyedRelationDefinitionLike,
    childWhere: WhereInput,
    context: ResolveContext,
    escalatable: boolean,
): Promise<typeof KEY_OVERFLOW | WhereInput> => {
    const meta = requireOperatorMeta(operator);
    const { clause, project } = joinColumns(relation);
    const keys = await projectChildKeys(relation, meta.negateChild ? { NOT: childWhere } : childWhere, project, context, escalatable);

    if (keys === KEY_OVERFLOW) {
        return KEY_OVERFLOW;
    }

    if (!meta.negated) {
        // `isNull: false` turns a NULL join column from unknown into false, so a `NOT` around this node (a read
        // forbid) keeps a row with no related record instead of hiding it. Without a `NOT` both exclude the row.
        return keys.length === 0 ? { [clause]: { in: keys } } : { AND: [{ [clause]: { in: keys } }, { [clause]: { isNull: false } }] };
    }

    if (meta.nullDisjunct) {
        return { OR: [{ [clause]: { notIn: keys } }, { [clause]: { isNull: true } }] };
    }

    return { [clause]: { notIn: keys } };
};

/**
 * A many-to-many operator is the semijoin run twice: the target rows matching the predicate (`every` runs it
 * negated, as {@link compileOperator} does), then the join rows pointing at them, then the parents those rows name.
 * Both child reads honour their own table's RLS filter, so a link the caller cannot see, or one to a target it
 * cannot read, matches nothing.
 *
 * Never EXISTS-escalated: the correlated push-down is built from one foreign key, and a join table is two. A key
 * set past the cap fails closed, like any semijoin whose relation is not co-located.
 */
const compileThroughOperator = async (
    operator: string,
    relation: ThroughRelationDefinitionLike,
    childWhere: WhereInput,
    context: ResolveContext,
): Promise<WhereInput> => {
    const meta = requireOperatorMeta(operator);
    const { from, table, to } = relation.through;
    const targetKeys = await projectBoundedKeys(relation, meta.negateChild ? { NOT: childWhere } : childWhere, "_id", context);
    // Nothing matched on the target side, so no join row can: skip the second read.
    const ownerKeys = targetKeys.length === 0 ? [] : await projectBoundedKeys({ table }, { [to]: { in: targetKeys } }, from, context);

    return { _id: meta.negated ? { notIn: ownerKeys } : { in: ownerKeys } };
};

/**
 * Phase 2: rewrite a pushable relation operator into a correlated-EXISTS marker
 * instead of a semijoin (no child fetch). The child predicate is RLS-merged
 * (`relationBaseWhere`) and recursively resolved — so a co-located grandchild
 * pushes down too. `every` ("no readable child violates W") negates only `W`,
 * leaving the RLS base intact, and emits `NOT EXISTS`; this mirrors the semijoin
 * truth table exactly (`NOT EXISTS` over a null/absent FK is naturally `true`,
 * matching the explicit `isNull` disjunct the semijoin path adds).
 */
const buildExistsMarker = async (
    operator: string,
    relation: KeyedRelationDefinitionLike,
    childWhere: WhereInput,
    parentTable: string,
    context: ResolveContext,
): Promise<WhereInput> => {
    const meta = requireOperatorMeta(operator);
    const base = context.relationBaseWhere?.(relation.table);
    const predicatePart: WhereInput = meta.negateChild ? { NOT: childWhere } : childWhere;
    const merged: WhereInput = base ? { AND: [base, predicatePart] } : predicatePart;
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: the child predicate may itself cross relations (multi-hop / nested push-down)
    const resolvedChild = await resolveForTable(merged, relation.table, context);
    const marker: RelationExistsMarker = { childWhere: resolvedChild, negated: meta.negated, parentTable, relation };

    return { [RELATION_EXISTS_KEY]: marker };
};

/** Reject a relation operator applied to a relation of the wrong cardinality. */
const assertCardinality = (operator: string, name: string, relation: RelationDefinitionLike): void => {
    const key = asRelationOperator(operator);
    const meta = key === undefined ? undefined : RELATION_OPERATOR_META[key];

    if (meta && meta.kind !== relation.kind) {
        throw new LunoraError("INTERNAL", `relation operator "${operator}" requires a to-${meta.kind} relation, but "${name}" is to-${relation.kind}`);
    }
};

/**
 * Resolve a single relation predicate object (`{ is: W }`, `{ some: W1, none:
 * W2 }`, …) into a flat clause, AND-ing every operator it carries. Throws on a
 * cardinality mismatch (`some` on a to-one, `is` on a to-many) — deny-by-default
 * rather than emit a silently-wrong query.
 */
const resolveRelationNode = async (
    name: string,
    relation: RelationDefinitionLike,
    predicate: Record<string, WhereInput>,
    parentTable: string,
    resolveContext: ResolveContext,
): Promise<WhereInput> => {
    const clauses: WhereInput[] = [];
    // A node the read policy marked unfiltered (a read `forbid`) is resolved over every child row, with no child
    // read filter at any depth below it.
    const context = Object.hasOwn(predicate, UNFILTERED_RELATION_SCOPE) ? { ...resolveContext, relationBaseWhere: undefined } : resolveContext;

    for (const operator of Object.keys(predicate)) {
        assertCardinality(operator, name, relation);

        const childWhere = predicate[operator] ?? {};

        if (relation.through !== undefined) {
            // eslint-disable-next-line no-await-in-loop -- sequential bounded resolution per operator, as below
            clauses.push(await compileThroughOperator(operator, relation, childWhere, context));

            continue;
        }

        const pushable = context.canPushExists?.(relation) ?? false;

        if (pushable && context.existsPushMode === "always") {
            // Forced push (parity tests / benchmarks): emit the EXISTS marker
            // without the semijoin probe.
            // eslint-disable-next-line no-await-in-loop -- sequential bounded resolution per operator (a non-pushable grandchild may still fetch)
            clauses.push(await buildExistsMarker(operator, relation, childWhere, parentTable, context));

            continue;
        }

        // Cost-based default: take the cheaper semijoin first. It only escalates
        // to the (pricier but unbounded) EXISTS push-down when the child key set
        // overflows the cap AND the relation is co-located (`pushable`); a
        // non-pushable overflow fails closed inside `compileOperator`.
        // eslint-disable-next-line no-await-in-loop -- one bounded child query per operator; sequential keeps the fan-out predictable
        const semijoin = await compileOperator(operator, relation, childWhere, context, pushable);

        if (semijoin === KEY_OVERFLOW) {
            // eslint-disable-next-line no-await-in-loop -- escalation path: build the inline subquery for this oversized node
            clauses.push(await buildExistsMarker(operator, relation, childWhere, parentTable, context));
        } else {
            clauses.push(semijoin);
        }
    }

    return combineAnd(clauses);
};

/** Resolve one `where` key (boolean group, relation node, or column passthrough) to a flat clause. */
const resolveKey = async (key: string, value: unknown, tableName: string, context: ResolveContext): Promise<WhereInput> => {
    if (key === "AND" || key === "OR") {
        const resolved: WhereInput[] = [];

        for (const branch of branchesOf(value)) {
            // eslint-disable-next-line no-await-in-loop, @typescript-eslint/no-use-before-define -- branches resolved in order; each may issue bounded child reads
            resolved.push(await resolveForTable(branch, tableName, context));
        }

        return { [key]: resolved };
    }

    if (key === "NOT") {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with resolveForTable
        return { NOT: await resolveForTable((value ?? {}) as WhereInput, tableName, context) };
    }

    const relation = context.schema.tables[tableName]?.relationMap?.[key];

    if (relation && isRelationPredicate(value)) {
        return resolveRelationNode(key, relation, value, tableName, context);
    }

    return { [key]: value };
};

/**
 * Walk `where` against `tableName`, returning a fresh tree with every relation
 * predicate rewritten to a flat clause. Per-key clauses are AND-combined (an
 * object's keys are conjoined anyway) so a rewritten `OR`/field clause can't
 * collide with an existing key.
 */
const resolveForTable = async (where: WhereInput, tableName: string, context: ResolveContext): Promise<WhereInput> => {
    const clauses: WhereInput[] = [];

    for (const key of Object.keys(where)) {
        // eslint-disable-next-line no-await-in-loop -- keys resolved in order; each may issue bounded child reads
        clauses.push(await resolveKey(key, where[key], tableName, context));
    }

    // A symbol key is not in `Object.keys`: carry an already-resolved marker through, or a re-resolved tree loses its EXISTS.
    const marker = where[RELATION_EXISTS_KEY];

    if (marker !== undefined) {
        clauses.push({ [RELATION_EXISTS_KEY]: marker });
    }

    return combineAnd(clauses);
};

/**
 * Pre-resolve every relation-crossing predicate in `where` into flat column
 * predicates, ready for `compileWhereSql`. Returns the input unchanged when there
 * are no relation predicates (the common path pays a single synchronous scan
 * and issues no extra query).
 */
const resolveRelationPredicates = async (where: WhereInput | undefined, options: ResolveRelationPredicatesOptions): Promise<WhereInput | undefined> => {
    // Before any child read: a caller's `where` may not carry the key the marker used to be written under.
    assertNoForgedRelationMarker(where);

    if (!where || !containsRelationPredicate(where, options.schema, options.tableName)) {
        return where;
    }

    if (options.relationBaseWhere !== undefined) {
        assertAcyclicReadPolicies(where, options.schema, options.tableName, options.relationBaseWhere);
    }

    return resolveForTable(where, options.tableName, {
        canPushExists: options.canPushExists,
        existsPushMode: options.existsPushMode ?? "auto",
        fetcher: options.fetcher,
        maxRelationKeys: options.maxRelationKeys ?? DEFAULT_MAX_RELATION_KEYS,
        relationBaseWhere: options.relationBaseWhere,
        schema: options.schema,
    });
};

/** Workerd's ceiling on the parameters one statement binds; past it SQLite raises a bare "too many SQL variables". */
const MAX_SEEK_PARAMETERS = 100;

/**
 * The values a `where` tree binds as parameters: one per comparison operand, none for `isNull`.
 * Used on the cursor seeks only, whose leaves are all plain comparisons.
 */
const boundValues = (where: WhereInput | undefined): number => {
    if (where === undefined) {
        return 0;
    }

    let count = 0;

    for (const [key, value] of Object.entries(where)) {
        if (key === "AND" || key === "OR") {
            count += (value as WhereInput[]).reduce((total, branch) => total + boundValues(branch), 0);
        } else if (key === "NOT") {
            count += boundValues(value as WhereInput);
        } else if (typeof value === "object" && value !== null) {
            count += Object.keys(value).filter((operator) => operator !== "isNull").length;
        } else {
            count += 1;
        }
    }

    return count;
};

/**
 * Compose the predicate, ordering and page size of a `findMany`-shaped read. This is the one
 * place that fixes the composition order, so `findMany` and `explain` cannot disagree about it:
 * the ordering and keyset seek come from the cursor's own columns; `baseWhere` (RLS / aggregate
 * scope) AND-merges with `where`; the soft-delete scope joins them; relation predicates are then
 * resolved to flat columns (the one await, which reads through `relation.fetcher`); and the seek
 * is ANDed in last. A malformed cursor or end cursor throws before any child fetch runs.
 *
 * `endCursor` adds the inclusive upper bound, so the read selects the fixed range
 * `(cursor, endCursor]` a reactive page subscribes to — the same bound `paginateStage` uses.
 * It is `buildSeekBeforeWhere` and not `NOT (after endCursor)`: for a nullable key the strict
 * seek is a bare comparator, and `NOT (col > x)` is UNKNOWN on a NULL row that sorts before `x`.
 *
 * Each dialect compiles the result to its own SQL. `fetchLimit` is `limit + 1`, the over-fetch
 * that tells the caller whether another page exists without a second query — except on a bounded
 * read, whose end is pinned, so there is no next page to probe for.
 */
const composeReadPredicate = async (
    definition: TableDefinitionLike,
    args: QueryArgs,
    relation: Omit<ResolveRelationPredicatesOptions, "relationBaseWhere">,
): Promise<{ fetchLimit: number | undefined; limit: number | undefined; orderKeys: OrderKey[]; predicate: WhereInput | undefined }> => {
    const orderKeys = normalizeOrderKeys(args.orderBy, definition.shape, {
        pinned: equalityPinnedFields(args.where),
        uniqueBy: uniqueIndexFields(definition.indexes, definition.shape),
    });
    // `typeof`, not truthiness, as in `paginateStage` and `findManyPage`: an empty string is a
    // malformed cursor to refuse, not an absent one to read past.
    const seek = typeof args.cursor === "string" ? buildSeekWhere(orderKeys, decodeCursor(args.cursor)) : undefined;
    const end = typeof args.endCursor === "string" ? buildSeekBeforeWhere(orderKeys, decodeCursor(args.endCursor)) : undefined;

    // A bounded read binds a second seek, so an ordering wide enough to fit one can overflow with
    // both. Refused here, with a reason, rather than failing to prepare with a bare SQLite error.
    if (end !== undefined && boundValues(seek) + boundValues(end) > MAX_SEEK_PARAMETERS) {
        throw new LunoraError(
            "BAD_REQUEST",
            `findMany: an endCursor read with this orderBy binds ${String(boundValues(seek) + boundValues(end))} cursor parameters, and a statement takes at most ${String(MAX_SEEK_PARAMETERS)} — order by fewer fields`,
        );
    }

    let predicate: WhereInput | undefined = mergeWhere(args.baseWhere, args.where);
    predicate = mergeWhere(predicate, softDeleteScope(definition.softDeleteMode, args.includeDeleted));

    // `relationBaseWhere` threads a child table's RLS read filter onto each relation hop, as the
    // `with`-load `resolveWith` calls do; without it a relation predicate could read rows the caller may not.
    predicate = await resolveRelationPredicates(predicate, { ...relation, relationBaseWhere: args.relationBaseWhere });

    for (const bound of [seek, end]) {
        if (bound) {
            predicate = predicate ? { AND: [predicate, bound] } : bound;
        }
    }

    const limit = typeof args.limit === "number" ? Math.max(0, Math.floor(args.limit)) : undefined;

    // One row past `limit`: on an open-ended read it says another page exists; on a bounded one,
    // that the cap cut the range short, which `findManyPage` reports as `splitRequired`.
    return { fetchLimit: limit === undefined ? undefined : limit + 1, limit, orderKeys, predicate };
};

/**
 * Turn the rows a composed `findMany` statement returned into its page envelope. Shared by every
 * store's `findMany` so the open-ended and bounded shapes cannot drift between them.
 *
 * Open-ended: the rows past `limit` are the over-fetch, so their presence is `!isDone` and the last
 * kept row is `continueCursor`. Bounded (`endCursor` set): the shape `query().paginate()` gives a
 * fixed range — `isDone: true`, `continueCursor` echoing `endCursor` so the next page still starts
 * exactly where this one ends, and `splitCursor` naming the midpoint row (`null` under two rows) so
 * a client whose page has grown can split it. The midpoint is taken over the rows RETURNED, after
 * `limit` caps them: a capped range then splits inside what was read, and the half past the split
 * reads the rows the cap held back. A capped range also answers `splitRequired: true`, so the
 * client splits it even when the rows returned are within its usual split threshold.
 *
 * Cursors encode the full rows, so call this before `applySelect` trims them.
 */
const findManyPage = (
    documents: Record<string, unknown>[],
    read: { endCursor?: null | string; limit: number | undefined; omitContinueCursor?: boolean; orderKeys: OrderKey[] },
): QueryPage => {
    const { endCursor, limit, omitContinueCursor, orderKeys } = read;
    const overLimit = limit !== undefined && documents.length > limit;
    const page = overLimit ? documents.slice(0, limit) : documents;

    if (typeof endCursor === "string") {
        // A range the cap cut short must split however few rows came back, so a single kept row
        // splits there; an uncut one under two rows is too small to split.
        let middle: Record<string, unknown> | undefined;

        if (page.length >= 2) {
            middle = page[Math.floor(page.length / 2) - 1];
        } else if (overLimit) {
            [middle] = page;
        }

        return {
            continueCursor: endCursor,
            isDone: true,
            page,
            // eslint-disable-next-line unicorn/no-null -- splitCursor is `null | string`; null marks "too small to split", as `paginateStage` returns it
            splitCursor: middle && omitContinueCursor !== true ? encodeCursor(middle, orderKeys) : null,
            // The client splits a page only once it outgrows twice its size; a cut page may never
            // get there, and the rows past the cut would stay out of reach.
            ...(overLimit ? { splitRequired: true } : {}),
        };
    }

    const last = page.at(-1);

    return {
        // eslint-disable-next-line unicorn/no-null -- QueryPage.continueCursor is `null | string`: null is the documented "no further page" cursor on the wire
        continueCursor: overLimit && last && omitContinueCursor !== true ? encodeCursor(last, orderKeys) : null,
        isDone: !overLimit,
        page,
    };
};

/**
 * A relation predicate whose target table a live shape cannot observe, and which
 * of the two reasons applies — they need different remedies in the message.
 */
type UnreplicableRelationHit = { kind: "memory" | "shard"; relation: string; target: string };

/** First unreplicable hit across a set of sibling sub-wheres (each scanned under `tableName`). */
const firstShardedHit = (branches: Iterable<WhereInput>, schema: ResolveContext["schema"], tableName: string): UnreplicableRelationHit | undefined => {
    for (const branch of branches) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a branch is itself a where to re-scan.
        const hit = findUnreplicableRelationTarget(branch, schema, tableName);

        if (hit) {
            return hit;
        }
    }

    return undefined;
};

/** Scan one `where` key (boolean branch or relation predicate) for an unreplicable-join hit. */
const inspectKey = (key: string, value: WhereInput[string], schema: ResolveContext["schema"], tableName: string): UnreplicableRelationHit | undefined => {
    if (key === "AND" || key === "OR") {
        return firstShardedHit(branchesOf(value), schema, tableName);
    }

    if (key === "NOT") {
        return firstShardedHit([(value ?? {}) as WhereInput], schema, tableName);
    }

    const relation = schema.tables[tableName]?.relationMap?.[key];

    if (!relation || !isRelationPredicate(value)) {
        return undefined;
    }

    // A many-to-many predicate reads the join table too, so the join table must be observable as well.
    const reached = relation.through === undefined ? [relation.table] : [relation.table, relation.through.table];
    const sharded = reached.find((table) => schema.tables[table]?.shardMode?.kind === "shardBy");

    if (sharded !== undefined) {
        return { kind: "shard", relation: key, target: sharded };
    }

    // A `.memory()` target is invisible for the same reason a memory-backed
    // shape table is (`recordCdc` never appends one), and it is invisible one
    // hop away: a write to the related table produces no changed key, so the
    // SOURCE table is never re-probed and the shape keeps whatever membership it
    // seeded with. Same refusal, different remedy.
    const memory = reached.find((table) => isMemoryTable(schema.tables[table]));

    if (memory !== undefined) {
        return { kind: "memory", relation: key, target: memory };
    }

    // The relation target isn't itself unreplicable, but its OWN nested predicate
    // may still hop into one — keep descending under the target table.
    return firstShardedHit(Object.values(value), schema, relation.table);
};

/**
 * Walk every relation predicate reachable from `where` (descending through
 * `AND`/`OR`/`NOT` branches and the nested where of each relation operator),
 * returning the first one whose target table a live shape cannot observe:
 * `.shardBy()` (the rows live in another DO) or `.memory()` (the rows never
 * reach the changelog). Relations to a `root` (same Durable Object) or
 * `.global()` (D1) table are fine.
 */
const findUnreplicableRelationTarget = (where: WhereInput, schema: ResolveContext["schema"], tableName: string): UnreplicableRelationHit | undefined => {
    for (const key of Object.keys(where)) {
        const hit = inspectKey(key, where[key], schema, tableName);

        if (hit) {
            return hit;
        }
    }

    return undefined;
};

/**
 * A shard-local shape cannot filter by a relation. Its seed and its per-flush membership probe compile `effectiveWhere`
 * straight to SQL over the shape's own table, with no step that resolves a relation predicate first, so the relation
 * key compiles as a column and matches nothing: the shape seeds empty and stays empty, with no error. And a write that
 * touches only the related table (a join row, a child) produces no changed key on the shape's own table, so the shape
 * would never be told its membership moved. A `.global()` shape is read through the store's `findMany`, which does
 * resolve relations, so it is exempt.
 */
const assertNoRelationPredicate = (effectiveWhere: WhereInput, schema: ResolveContext["schema"], table: string): void => {
    if (schema.tables[table]?.shardMode?.kind === "global" || !containsRelationPredicate(effectiveWhere, schema, table)) {
        return;
    }

    throw Object.assign(
        new Error(
            `shape on "${table}" filters by a relation, which a shard-local shape cannot replicate: its seed and membership probe read "${table}" alone, so the relation never matches, and a write that only touches the related table never moves the shape. Fix it by (a) denormalizing the related columns into "${table}" and filtering on those, (b) moving "${table}" to .global() so it is served through the latency-tiered D1 shape tier, or (c) reading it through a live query (\`useQuery\`), which does resolve relations.`,
        ),
        { code: "SHAPE_RELATION_PREDICATE", name: "LunoraError", status: 400 },
    );
};

/**
 * Registration-time guard for partial-replication shapes: both ways a shape can
 * name rows its poke loop is unable to observe. Called from the generated
 * `resolveShape` override the moment a socket subscribes — the first point the
 * compiled predicate and the schema are both in hand.
 *
 * **1. The shape's own table is `.memory()`.** A shard-local shape replicates FROM
 * `__cdc_log`, and `recordCdc` deliberately never appends a memory table (see
 * `ctx-db.ts`: its rows do not survive the next eviction, and log retention is
 * opt-in, so a heartbeat-rate presence table would grow the log without bound).
 * So `readCdcChangeKeys` returns nothing for it on every flush, `buildShapeDiff`
 * returns `[]` before it ever probes membership, and the shape seeds once and
 * then never moves again — no error, no counter, nothing to grep. Refused here
 * rather than left to freeze silently.
 *
 * There is no fix available further down: a full-membership re-probe per poke
 * would emit upserts but could never emit a DELETE, because without the log
 * nothing records which keys left, and the snapshot-diff tier that solves exactly
 * this for `.global()` tables (`diffGlobalMembership` against
 * `__global_shape_snapshot`) is wired to the D1 read path.
 *
 * **2. The predicate joins a `.shardBy()` or `.memory()` table.** A live shape can
 * only be poked from the op-log of its OWN Durable Object, so an `effectiveWhere`
 * that joins to a sharded table reaches rows that live in other DOs the poke loop
 * can never observe — and a `.memory()` target is invisible for reason 1 one hop
 * away: its writes never enter CDC, so the source table gets no changed key and
 * the shape retains stale membership indefinitely. Both are found by the same
 * recursive walk over the relation predicates, which is what carries the check
 * through `AND`/`OR`/`NOT` branches and nested relation wheres.
 */
const assertShapeShardable = (effectiveWhere: WhereInput | undefined, schema: ResolveContext["schema"], table: string): void => {
    if (isMemoryTable(schema.tables[table])) {
        throw Object.assign(
            new Error(
                `shape on "${table}" replicates from the changelog, which never records a .memory() table — the shape would seed once and never update again. Fix it by (a) dropping .memory() from "${table}" so its writes reach the changelog, or (b) reading it through a live query (\`useQuery\`), which refreshes off the changed-table set rather than the log.`,
            ),
            { code: "SHAPE_MEMORY_TABLE", name: "LunoraError", status: 400 },
        );
    }

    if (!effectiveWhere) {
        return;
    }

    const offending = findUnreplicableRelationTarget(effectiveWhere, schema, table);

    if (!offending) {
        assertNoRelationPredicate(effectiveWhere, schema, table);

        return;
    }

    if (offending.kind === "memory") {
        throw Object.assign(
            new Error(
                `shape on "${table}" joins the .memory() table "${offending.target}" via relation "${offending.relation}" — writes to a .memory() table never reach the changelog, so the shape is never told its membership changed and would serve stale rows indefinitely. Fix it by (a) dropping .memory() from "${offending.target}", or (b) reading it through a live query (\`useQuery\`), which refreshes off the changed-table set rather than the log.`,
            ),
            { code: "SHAPE_MEMORY_TABLE", name: "LunoraError", status: 400 },
        );
    }

    throw Object.assign(
        new Error(
            `shape on "${table}" joins the sharded table "${offending.target}" via relation "${offending.relation}" — a live shape cannot replicate rows that live in another shard's Durable Object. Fix it by (a) denormalizing the joined columns into "${table}", or (b) moving "${offending.target}" to .global() so it is served through the latency-tiered D1 shape tier.`,
        ),
        { code: "SHAPE_CROSS_SHARD_JOIN", name: "LunoraError", status: 400 },
    );
};

export {
    assertFlatPredicate,
    assertShapeShardable,
    composeReadPredicate,
    containsRelationPredicate,
    DEFAULT_MAX_RELATION_KEYS,
    findManyPage,
    isRelationPredicate,
    relationPredicateTables,
    resolveRelationPredicates,
};
export type { RelationExistsMarker, ResolveRelationPredicatesOptions };
