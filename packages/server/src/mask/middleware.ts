/**
 * `mask(policies)` — the procedure-builder middleware that activates Dynamic
 * Data Masking for the downstream handler. The column-level analogue of
 * `rls(policies)` (`../rls/middleware`): RLS filters which **rows** a caller
 * sees; masking transforms which **column values** are returned in the clear.
 *
 * What it does, at runtime:
 *
 * 1. **Reads** — wraps the row-returning readers (`findMany` / `findFirst` /
 * `findFirstOrThrow` / `get` / `query` / `rankPage`). For every row of a masked
 * table, each declared column is rewritten by its strategy (`"redact"` → `null`,
 * `"hash"` → a stable non-reversible token, or a custom `MaskFn`). The stored row
 * is never touched — only the value handed back.
 *
 * **`with` relations are masked too.** Rows pulled in as a relation are hydrated
 * below the `ctx.db` facade by the relation loader, on a path this middleware
 * never sees, so the mask is threaded down as a `relationMask` hook the loader
 * applies per hop with that hop's TARGET table — exactly how `rls()` threads
 * `relationBaseWhere`. `ctx.db.posts.findMany({ with: { author: true } })`
 * therefore masks each `author` by the `users` policy, at every nesting depth;
 * without it, chaining `with` reached masked columns on tables the caller could
 * not even name directly.
 *
 * The ONE hop a mask cannot follow is the cross-shard one — a `.global()` (D1)
 * parent loading a `.shardBy()` child, where nested rows are hydrated on the
 * serving shard and a mask policy (a closure over this request) cannot be sent
 * along. That case is REFUSED with `MASK_UNSUPPORTED` rather than served in the
 * clear; the hop's own rows still mask normally.
 *
 * 2. **Analytical reductions fail closed** — `aggregate` / `groupBy` over a
 * masked column throw `LunoraError("MASK_UNSUPPORTED")`: a group key *is* the
 * raw value and an aggregate is computed *from* it, so neither can be served
 * without leaking what the mask hides. `count` / `rank` / `rankBefore` /
 * `rankPage` return no column value, but a caller-reachable `where`/`baseWhere`
 * on any of them is a presence oracle the same way it is on a read, so all four
 * are guarded like `findMany` before delegating. `rankPage` additionally masks
 * its returned page like `findMany`.
 *
 * **Residual read-position oracles (no column value, but ordinal/sort leaks the
 * hidden value) — closed to different degrees:**
 * - A masked-column `where`/`baseWhere` filter on ANY read (including
 * `rank`/`rankBefore`/`rankPage` above) is closed — at ANY depth: the root
 * `where`, a relation predicate inside it (`{ author: { is: { ssn: … } } }`),
 * and every `with` hop's own `where`/`orderBy`. The engine honours a per-hop
 * predicate, so a returned-or-absent CHILD answers the same guess a root filter
 * would while the response column is dutifully `null`. Depth checks run even
 * when the ROOT table carries no mask (a `posts` read reaching a masked `users`).
 * - An index RANGE/SEARCH callback (`withIndex(name, q => …)`/
 * `withSearchIndex(...)`) referencing a masked column is closed
 * (`assertIndexFieldsAllowed`).
 * - A BARE `withIndex(name)` scan (no range callback) over an index whose
 * DECLARED fields include a masked column, a `rank`/`rankBefore`/`rankPage`
 * read over a rank index whose declared `sortBy`/`partitionBy` names a masked
 * column (`rankBefore`'s oracle is its `sortValues` argument, not `where` —
 * its real options carry no `where`/`baseWhere` at all), and a `withGeoIndex`
 * read over a geo index whose declared field is masked (its `near`/`within`
 * builder exposes no column name to a callback recorder, but the returned
 * rows are sorted by distance from the caller's own query point, which lets a
 * point/radius sweep trilaterate the hidden coordinate — the same shape of
 * oracle, over a `v.geoPoint()` column instead of a scalar), are all closed
 * by `assertIndexDeclarationAllowed`, which reads an index→fields map. The
 * engine's writer publishes one derived from its own schema
 * (`DatabaseWriterLike.indexFields`), so an app passes nothing; `MaskOptions.indexFields`
 * (`indexFieldsFromSchema(schema)`, or a hand-written map) decides which indexes are known, while the writer's fields for a
 * known index are always checked as well. An index
 * the map does not declare (a writer without a map, or a partial override) cannot be
 * told from a harmless one, so the guard REFUSES every such index, geo and rank
 * read of a masked table. A keyset cursor (`continueCursor` /
 * `splitCursor`, a rank key) is the base64 of the sort-key values, so an
 * unchecked index over a masked column returns the raw value beside a nulled
 * cell, and a cursor forged from a guess seeks by it; neither can be closed by
 * rewriting the output.
 * - `aggregateIndexes` are deliberately NOT part of this: an aggregate reduction
 * is already guarded column-by-column by `assertReductionAllowed` above, and is
 * no ordinal oracle. `ctx.vectors` is a sibling field of `ctx.db`, so the
 * middleware re-binds it: each match is re-read through the masked `ctx.db` and
 * its metadata comes from that row, a metadata filter on a masked column is
 * refused, and `getByIds` drops the embedding of a masked source column.
 *
 * 3. **Writes pass through untouched** — `insert` / `patch` / `replace` /
 * `delete` are never wrapped, so masking can't corrupt stored data. Masking is
 * an output filter, full stop.
 *
 * 4. **Opt-in scope** — a mask applies only inside procedures whose builder
 * chain includes this middleware. A procedure without `.use(mask(...))` sees
 * the unwrapped `ctx.db`. Internal procedures (`internalQuery` / … ) therefore
 * bypass masking simply by not adding it — trusted server-side reads see clear
 * data, exactly as they bypass RLS.
 *
 * 5. **Fail closed** — a `MaskFn` that throws redacts the cell to `null` rather
 * than leak the raw value.
 *
 * Signature-compatible with the builder's `Middleware<>`, so `.use(mask(...))`
 * slots in like any other middleware. Composes with `rls()` in either order:
 * each wraps `ctx.db` and forwards it via `next({ ctx: { db } })`, so
 * `.use(rls(...)).use(mask(...))` yields rows that are both row-filtered and
 * column-masked.
 */
import { LunoraError } from "@lunora/errors";
import { scopeVectors, topLevelConjuncts, whereOfFilter, wherePrefilter } from "@lunora/shard-engine";

import { fnv1aHex } from "../../../../shared/fnv1a";
import { rootOfFieldPath } from "../../../../shared/json-field-path";
import { isRelationPredicate } from "../../../../shared/relation-operators";
import type { PolicyMiddleware } from "../builder/types";
import type { QueryPlan } from "../data-model";
import type { FacadeEntry } from "../facade";
import { bindOrm, copyDatabaseEntries } from "../facade";
import { optionalWriterOverride } from "../optional-writer-override";
import type { ShardRankPageResultLike } from "../rank-page-rows-shape";
import type { RelationWriteInfosLike } from "../relation-writes";
import type { ExplainLayer } from "../rls/explain-layers";
import { tagExplainLayers } from "../rls/explain-layers";
import type { AuthLike } from "../rls/middleware";
import { indexRolePermissions, resolvePolicyAuth } from "../rls/middleware";
import type { IndexFieldsByTable, SchemaColumns } from "../schema";
import { tagMaskMiddleware } from "./policy-tag";
import type { MaskColumns, MaskContext, MaskOptions, MaskPolicies } from "./types";

/**
 * The `.rls("required")` guard's relation gate, keyed as `@lunora/shard-engine`
 * keys it. Forwarded onto the mask wrapper so an `rls()` step below this one
 * still refuses an unpoliced protected relation child: `copyDatabaseEntries`
 * drops non-enumerable keys, and without the gate that step reads such a
 * child as unrestricted. The guard's unwrap key is deliberately NOT forwarded —
 * an `rls()` step that recovered the raw writer would route its policy tables
 * around this mask.
 */
const RLS_RELATION_GATE_SYMBOL = Symbol.for("lunora.ctxdb.rls-relation-gate");

interface QueryPage {
    continueCursor: null | string;
    isDone: boolean;
    page: Record<string, unknown>[];
}

interface QueryArgs {
    baseWhere?: unknown;
    cursor?: null | string;
    limit?: number;
    orderBy?: ReadonlyArray<Record<string, unknown>>;
    /** Per-target-table mask applied to `with`-hydrated children — mirrors `@lunora/shard-engine`'s `RelationMask`. */
    relationMask?: (table: string, rows: Record<string, unknown>[]) => Record<string, unknown>[];
    where?: unknown;
    with?: Record<string, unknown>;
}

interface AggregateArgs {
    baseWhere?: Record<string, unknown>;
    field?: string;
    op: string;
    where?: unknown;
}

interface GroupByArgs {
    agg?: { field?: string; op: string };
    baseWhere?: Record<string, unknown>;
    by: ReadonlyArray<string>;
    where?: unknown;
}

/** One row of a `.collectWithScores()` result — mirrors `@lunora/shard-engine`'s `ScoredDocument`. */
type ScoredDocument = GeoScoredDocument | SearchScoredDocument;

/** A `.withGeoIndex()` row — mirrors `@lunora/shard-engine`'s `GeoScoredDocument`. */
interface GeoScoredDocument {
    distanceMeters: null | number;
    document: Record<string, unknown>;
    score?: never;
}

/** A `.withSearchIndex()` row — mirrors `@lunora/shard-engine`'s `SearchScoredDocument`. */
interface SearchScoredDocument {
    distanceMeters?: never;
    document: Record<string, unknown>;
    score: number;
}

interface TableReaderLike {
    [Symbol.asyncIterator]: () => AsyncIterator<Record<string, unknown>>;
    collect: () => Promise<Record<string, unknown>[]>;
    collectWithScores: () => Promise<ScoredDocument[]>;
    filter: (predicate: (document: Record<string, unknown>) => boolean) => TableReaderLike;
    first: () => Promise<Record<string, unknown> | null>;
    order: (direction: "asc" | "desc") => TableReaderLike;
    paginate: (options: { cursor?: null | string; numItems: number }) => Promise<QueryPage>;
    take: (limit: number) => Promise<Record<string, unknown>[]>;
    unique: () => Promise<Record<string, unknown> | null>;
    withGeoIndex: (indexName: string, build: (q: unknown) => unknown) => TableReaderLike;
    withIndex: (indexName: string, range?: (q: unknown) => unknown) => TableReaderLike;
    withSearchIndex: (indexName: string, search: (q: unknown) => unknown) => TableReaderLike;
}

/**
 * Structural projection of the runtime ORM writer — the same subset
 * `../rls/middleware` mirrors, so the wrapper is interchangeable between
 * `@lunora/do`'s and `@lunora/d1`'s `DatabaseWriterLike` without an
 * inter-package dependency. `rankBefore` is optional (the D1 twin omits it).
 */
interface MaskDatabase {
    aggregate: (tableName: string, options: AggregateArgs) => Promise<null | number | string>;

    count: (tableName: string, whereOrArgs?: unknown) => Promise<number>;
    delete: (table: string, id: string) => Promise<void>;
    deleteMany: (table: string, ids: ReadonlyArray<string>, options?: { limit?: number }) => Promise<{ deleted: number }>;
    deleteWhere?: (tableName: string, where: Record<string, unknown>, options?: { limit?: number }) => Promise<{ deleted: number }>;
    explain: (tableName: string, args?: QueryArgs) => Promise<QueryPlan>;
    findFirst: (tableName: string, args?: QueryArgs) => Promise<Record<string, unknown> | null>;
    findFirstOrThrow: (tableName: string, args?: QueryArgs) => Promise<Record<string, unknown>>;
    findMany: (tableName: string, args?: QueryArgs) => Promise<QueryPage>;
    get: (table: string, id: string) => Promise<Record<string, unknown> | null>;
    groupBy: (tableName: string, options: GroupByArgs) => Promise<ReadonlyArray<{ key: Record<string, unknown>; value: null | number | string }>>;

    /**
     * The index→declared-fields map the engine derives from its schema (see `@lunora/shard-engine`'s
     * `DatabaseWriterLike.indexFields`). `mask()` reads it when `MaskOptions.indexFields` is absent; a writer that
     * lacks it leaves every index read of a masked table refused.
     */
    readonly indexFields?: IndexFieldsByTable;
    insert: (tableName: string, document: Record<string, unknown>) => Promise<string>;
    insertMany: (
        tableName: string,
        documents: ReadonlyArray<Record<string, unknown>>,
        options?: { limit?: number; skipDuplicates?: boolean },
    ) => Promise<(string | null)[]>;
    lookupById?: (id: string, expectedTable?: string) => Promise<null | { row: Record<string, unknown>; tableName: string }>;
    patch: (table: string, id: string, patch: Record<string, unknown>) => Promise<void>;
    patchIf?: (
        tableName: string,
        id: string,
        args: { maxAttempts?: number; patch: Record<string, unknown>; where: Record<string, unknown> },
    ) => Promise<{ applied: boolean; attempts: number; doc: Record<string, unknown> | null }>;
    patchMany: (
        table: string,
        patches: ReadonlyArray<{ id: string; patch: Record<string, unknown> }>,
        options?: { limit?: number },
    ) => Promise<{ patched: number }>;
    patchWhere?: (
        tableName: string,
        args: { patch: Record<string, unknown>; where: Record<string, unknown> },
        options?: { limit?: number },
    ) => Promise<{ patched: number }>;
    query: (tableName: string) => TableReaderLike;
    rank: (tableName: string, indexName: string, options: unknown) => Promise<null | { position: number; total: number }>;
    rankBefore?: (tableName: string, indexName: string, options: unknown) => Promise<{ before: number; total: number }>;
    rankPage: (tableName: string, indexName: string, options?: unknown) => Promise<QueryPage>;
    /** Cross-shard companion to `rankPage`, gated the same way `rankPage` is masked below. */
    rankPageRows?: (tableName: string, indexName: string, options?: unknown) => Promise<ShardRankPageResultLike>;

    /**
     * Relation-graph traversal. Its rows come from tables the caller never
     * names, at every hop — exactly the `with`-hop problem — so it is masked
     * through the same `relationMask` hook rather than by a per-table wrapper
     * here. Structural mirror of `@lunora/shard-engine`'s `RelatedOptions` /
     * `RelatedPage`, narrowed to what this wrapper touches.
     */
    related?: (
        start: Record<string, unknown>,
        options?: { relationMask?: (table: string, rows: Record<string, unknown>[]) => Record<string, unknown>[] },
    ) => Promise<{ continueCursor: null | string; isDone: boolean; nodes: { document: Record<string, unknown> }[] }>;

    relationWrites?: Readonly<Record<string, RelationWriteInfosLike>>;

    replace: (table: string, id: string, document: Record<string, unknown>) => Promise<void>;

    /**
     * The columns each table currently declares (see `@lunora/shard-engine`'s `DatabaseWriterLike.schemaColumns`).
     * `mask()` refuses a policy naming a table or column that is not in it; a writer that lacks it leaves the policy
     * names unchecked.
     */
    readonly schemaColumns?: SchemaColumns;
}

interface MaskContextIn {
    auth?: AuthLike;
    db: MaskDatabase;
}

/**
 * Apply one column strategy to one cell value. **Fails closed**: any thrown
 * error (a custom `MaskFn` that blows up, a non-serialisable value handed to
 * `"hash"`) redacts to `null` rather than leak the raw value.
 *
 * `"hash"` passes `null`/`undefined` through and hashes a `bigint` over its
 * decimal form (`123n` → `fnv1aHex("123")`) — `JSON.stringify` throws on a
 * bigint, so without the case a `v.bigint()` column would fail closed to `null`
 * instead of producing the stable token `"hash"` exists for. The digest itself is
 * `shared/fnv1a.ts`, shared with the studio's preview
 * (`packages/studio/src/lib/mask-preview.ts`) so the two cannot drift; that file
 * also carries the security caveats of `"hash"`.
 */
const applyStrategy = <Context>(strategy: MaskColumns<Context>[string], value: unknown, context: MaskContext<Context>): unknown => {
    try {
        if (strategy === "redact") {
            // eslint-disable-next-line unicorn/no-null -- redaction drops the cell to the null sentinel
            return null;
        }

        if (strategy === "hash") {
            if (value === null || value === undefined) {
                return value;
            }

            if (typeof value === "bigint") {
                return fnv1aHex(value.toString());
            }

            return fnv1aHex(typeof value === "string" ? value : JSON.stringify(value));
        }

        return strategy(value, context);
    } catch {
        // eslint-disable-next-line unicorn/no-null -- fail closed: a throwing strategy must never surface the raw value
        return null;
    }
};

/**
 * Return a shallow copy of `row` with each masked column rewritten by its
 * strategy. Columns absent on the row are skipped. The per-cell context carries
 * the ORIGINAL row (not the partially-masked copy) so a `MaskFn` branching on a
 * sibling column sees clear data.
 */
const maskRow = <Context>(row: Record<string, unknown>, columns: MaskColumns<Context>, base: MaskContext<Context>): Record<string, unknown> => {
    const out = { ...row };

    // `Object.keys` rather than `Object.entries`: no `[column, strategy]` pair is allocated per column per row.
    for (const column of Object.keys(columns)) {
        if (!(column in out)) {
            continue;
        }

        const strategy = columns[column] as MaskColumns<Context>[string];

        // `"redact"` and `"hash"` never read the context, so only a custom `MaskFn` pays for building one.
        out[column] = applyStrategy(strategy, row[column], typeof strategy === "function" ? { ...base, column, row } : base);
    }

    return out;
};

const maskPage = <Context>(page: QueryPage, columns: MaskColumns<Context>, base: MaskContext<Context>): QueryPage => {
    return { ...page, page: page.page.map((row) => maskRow(row, columns, base)) };
};

/**
 * Is `field` a masked column, or a path into one? A dotted key (`profile.ssn`) reaches INSIDE its first
 * segment's column, so it is as much a probe of a masked `profile` as `profile` itself. Every guard that compares
 * a name from the caller to the masked columns goes through here, so the next one cannot forget the path case.
 * `masked` is a column map or a set of column names.
 */
const isMaskedField = (masked: ReadonlySet<string> | Readonly<Record<string, unknown>>, field: string): boolean => {
    const root = rootOfFieldPath(field);

    return masked instanceof Set ? masked.has(root) : Object.hasOwn(masked, root);
};

/**
 * SECURITY (value oracle on the index path): `withIndex` / `withSearchIndex`
 * constrain WHICH rows are fetched by a caller-supplied range/search over a
 * column. If that column is masked, a caller can
 * `query(table).withIndex("by_ssn", q => q.eq("ssn", guess)).first()` — or the
 * search-index twin `q => q.search("email", term)` — and confirm / binary-search
 * the exact value the mask is meant to hide. It is the same oracle
 * `assertWhereAllowed` (below) closes on the `where` path, reached instead
 * through the index builder.
 *
 * Unlike `where` (a plain object walked by `assertWhereScope`), the
 * range/search is a builder CALLBACK (`q => q.eq("ssn", x)`), so the referenced
 * fields aren't statically inspectable. Run the callback once against a
 * recording proxy: its blanket `get` trap turns EVERY property access into a
 * method that captures its first positional argument — the field name is ALWAYS
 * the first argument of every builder method (`eq`/`gt`/`gte`/`lt`/`lte` on the
 * index range, `eq`/`search` on the search filter) — and returns a fresh
 * recorder so the chain (`q.eq(...).gt(...)`) keeps recording. Recording through
 * a blanket trap rather than a fixed method allow-list FAILS CLOSED: a
 * field-naming method added to the builder later still records its field with no
 * change here. Then reject if any recorded field is masked, mirroring
 * `assertWhereAllowed`'s message.
 *
 * The callback runs twice — here on the recorder, then on the real builder in
 * `reader.withIndex`/`withSearchIndex`. The builder callbacks are pure (they
 * only push into a fresh per-call stage; see `@lunora/do`'s `createRangeBuilder`
 * / `createSearchBuilder`), so the dry pass is side-effect free. `withIndex`'s
 * `range` is optional (a bare index scan) — with no callback there is no field
 * to record and nothing to reject HERE; the sibling `assertIndexDeclarationAllowed`
 * (in `wrapDatabase`, called before this one) closes that bare-scan case instead,
 * from the index's DECLARED fields rather than a recorded callback reference.
 */
const assertIndexFieldsAllowed = <Context>(
    builderCallback: ((q: unknown) => unknown) | undefined,
    columns: MaskColumns<Context>,
    tableName: string,
    method: string,
): void => {
    if (typeof builderCallback !== "function") {
        return;
    }

    const referenced = new Set<string>();

    const makeRecorder = (): unknown =>
        new Proxy(
            {},
            {
                get:
                    () =>
                    (field: unknown): unknown => {
                        if (typeof field === "string") {
                            referenced.add(field);
                        }

                        return makeRecorder();
                    },
            },
        );

    builderCallback(makeRecorder());

    for (const field of referenced) {
        if (isMaskedField(columns, field)) {
            throw new LunoraError("MASK_UNSUPPORTED", `${method}() filtering "${tableName}" by masked column "${field}" is not supported`);
        }
    }
};

/**
 * How deep `assertWhereScope` walks before refusing. The guard recurses
 * once per array, group and relation level, so an unbounded caller-supplied
 * filter (a `v.any()` arg forwarded to a read) would otherwise overflow the
 * stack as an unmapped `RangeError`. 64 mirrors `@lunora/wire`'s own nesting
 * cap, which every wire-decoded `where` already sits under.
 */
const MAX_WHERE_DEPTH = 64;

/**
 * Walk a `where` clause and throw on the first reference to a masked column.
 *
 * `scope` is the masked-column set the CURRENT nesting level is checked
 * against — the root table's columns at the top, `anywhere` (every column the
 * mask masks on any table) once a relation node has been crossed. `AND`/`OR`/`NOT` stay at the same level
 * whatever their shape, nested arrays and object-valued groups included, so
 * the guard does not depend on how an engine compiles a malformed group; a
 * relation node (`{ author: { is: {…} } }`) descends one. The engine's own relation marker is a symbol key, which
 * `Object.entries` never yields, so every string key here is a caller's and is checked as a column. A clause nested past {@link MAX_WHERE_DEPTH}
 * is refused rather than walked: the guard cannot clear what it has not read.
 */
const assertWhereScope = (where: unknown, scope: ReadonlySet<string>, anywhere: ReadonlySet<string>, label: string, method: string, depth = 0): void => {
    if (!where || typeof where !== "object") {
        return;
    }

    if (depth >= MAX_WHERE_DEPTH) {
        throw new LunoraError(
            "MASK_UNSUPPORTED",
            `${method}() filtering "${label}" with a where nested deeper than ${String(MAX_WHERE_DEPTH)} levels is not supported`,
        );
    }

    if (Array.isArray(where)) {
        for (const clause of where) {
            assertWhereScope(clause, scope, anywhere, label, method, depth + 1);
        }

        return;
    }

    for (const [key, value] of Object.entries(where as Record<string, unknown>)) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutually recursive pair; neither is called until both are bound
        assertWhereEntry(key, value, scope, anywhere, label, method, depth + 1);
    }
};

/** One `where` entry: a logical connector, a column, or a relation node. */
const assertWhereEntry = (
    key: string,
    value: unknown,
    scope: ReadonlySet<string>,
    anywhere: ReadonlySet<string>,
    label: string,
    method: string,
    depth: number,
): void => {
    if (key === "AND" || key === "OR" || key === "NOT") {
        assertWhereScope(value, scope, anywhere, label, method, depth);

        return;
    }

    // The engine's relation marker used to be this string key; it reads another table without this guard's scope,
    // so a caller's copy is refused here too, whatever engine sits underneath.
    if (key === "__relationExists") {
        throw new LunoraError("BAD_REQUEST", `${method}() where: "${key}" is reserved and cannot be used as a field name`);
    }

    // Column check FIRST: a masked column is refused whatever its value looks
    // like, so `{ ssn: { is: … } }` cannot dress a column filter up as a
    // relation node and walk past the guard.
    if (isMaskedField(scope, key)) {
        throw new LunoraError("MASK_UNSUPPORTED", `${method}() filtering "${label}" by masked column "${key}" is not supported`);
    }

    // A relation node: `key` names a RELATION, not a column of this level —
    // but its bodies filter the related table, so they are checked against
    // the union scope.
    if (isRelationPredicate(value)) {
        for (const body of Object.values(value)) {
            assertWhereScope(body, anywhere, anywhere, `${label}.${key}`, method, depth);
        }
    }
};

/** Every column a `where` names, connectors descended; `undefined` for a relation node, a marker or a malformed group. */
const columnsNamedBy = (where: unknown, depth = 0): string[] | undefined => {
    if (depth >= MAX_WHERE_DEPTH || where === null || typeof where !== "object") {
        return undefined;
    }

    const found: string[] = [];

    for (const member of Array.isArray(where) ? (where as unknown[]) : [where]) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutually recursive pair; neither is called until both are bound
        const named = namedByMember(member, depth);

        if (named === undefined) {
            return undefined;
        }

        found.push(...named);
    }

    return found;
};

const namedByMember = (member: unknown, depth: number): string[] | undefined => {
    if (member === null || typeof member !== "object" || Array.isArray(member)) {
        return undefined;
    }

    const found: string[] = [];

    for (const [key, value] of Object.entries(member as Record<string, unknown>)) {
        if (key.startsWith("__") || isRelationPredicate(value)) {
            return undefined;
        }

        const inner = key === "AND" || key === "OR" || key === "NOT" ? columnsNamedBy(value, depth + 1) : [key];

        if (inner === undefined) {
            return undefined;
        }

        found.push(...inner);
    }

    return found;
};

/**
 * Carry a policy predicate's `where` through the masked reader, so a reader that can push SQL still narrows its read.
 * The predicate sees the MASKED row, so only the conjuncts that name no masked column are handed on, as a pre-filter:
 * SQL may keep extra rows (the predicate still decides every one) but a masked column never reaches it.
 */
const carryWhere = <Context>(
    predicate: (document: Record<string, unknown>) => boolean,
    masked: (document: Record<string, unknown>) => boolean,
    columns: MaskColumns<Context>,
) => {
    const where = whereOfFilter(predicate);
    const safe =
        where === undefined
            ? []
            : topLevelConjuncts(where).filter((conjunct) => {
                  const named = columnsNamedBy(conjunct);

                  return named?.every((field) => !isMaskedField(columns, field)) === true;
              });

    return safe.length === 0 ? masked : wherePrefilter({ AND: safe }, masked);
};

/**
 * Build a writer that masks row-returning reads against the underlying
 * `MaskDatabase`. Fresh closure per request so each `MaskFn` sees the live ctx.
 */
const wrapDatabase = <Context>(
    base: MaskDatabase,
    perTable: Map<string, MaskColumns<Context>>,
    context: MaskContext<Context>,
    indexFields: { derived: IndexFieldsByTable | undefined; override: IndexFieldsByTable | undefined },
): MaskDatabase => {
    // `rankBefore`/`rankPageRows` are both optional (the D1 twin omits both) —
    // captured here so `optionalWriterOverride` below can call each without
    // re-narrowing `base.<method>` inside the nested closure.
    const baseRankBefore = base.rankBefore;
    const baseRankPageRows = base.rankPageRows;

    /**
     * The per-relation-hop mask, attached to every `with`-bearing read the way
     * `rls()` attaches `relationBaseWhere`. This middleware sits ABOVE `ctx.db`,
     * so it only ever sees the rows of the table named in the call — children
     * pulled in by `with` are hydrated below it by the relation loader and would
     * come back in the clear, letting `findMany("posts", { with: { author: true } })`
     * read a masked `users.email` that a direct `users` read would have hidden
     * (and, chained, reach tables the caller can't name at all). The loader calls
     * this per hop with the hop's TARGET table, at every nesting depth it can
     * reach — see the module docblock for the one hop (cross-shard) it cannot.
     */
    const relationMask = (table: string, rows: Record<string, unknown>[]): Record<string, unknown>[] => {
        const columns = perTable.get(table);

        return columns ? rows.map((row) => maskRow(row, columns, context)) : rows;
    };

    /**
     * Attach {@link relationMask} to a read's args.
     *
     * COMPOSES rather than overwrites: `.use(mask(A)).use(mask(B))` stacks two
     * wrappers, and the inner one's args already carry its own hook — replacing it
     * would silently drop that policy from every `with`-hydrated child while
     * top-level rows still got both, which is exactly the asymmetry that makes a
     * masking bug hard to see.
     *
     * ORDER MATTERS, and it is the reverse of what the nesting suggests. The
     * middleware chain is an onion: `.use(mask(A))` wraps `ctx.db` first, then
     * `.use(mask(B))` wraps THAT, so the handler holds B's writer. A top-level row
     * therefore comes back through A's mask and then B's — A first. But the args
     * travel the other way: B attaches its hook, then A sees it as `inner`. Running
     * `relationMask(inner(rows))` here would apply B then A, so a relation row would
     * resolve a stacked policy in the opposite order from a top-level one (an inner
     * `"redact"` under an outer `"hash"` would yield `null` on the parent and a hash
     * on the child). Applying THIS hook first and handing the result to `inner`
     * restores A-then-B on both paths.
     */
    const withRelationMask = (args?: QueryArgs): QueryArgs => {
        const inner = args?.relationMask;

        return { ...args, relationMask: inner === undefined ? relationMask : (table, rows) => inner(table, relationMask(table, rows)) };
    };

    /**
     * SECURITY (position oracle on the index DECLARATION path): `assertIndexFieldsAllowed`
     * (below) closes a range/search CALLBACK that references a masked field, but a
     * BARE `withIndex(name)` (no callback) gives its recorder nothing to observe —
     * it still returns every row ordered by the index's declared sort key. If that
     * key is a masked column, the ordinal position of every returned row leaks the
     * hidden value (one known plaintext neighbour bounds the rest). The same
     * oracle applies directly to `rank`/`rankPage`/`rankBefore`, which return the
     * row's ordinal, and to `withGeoIndex`, which returns rows sorted by distance
     * from the caller's own query point — an attacker sweeping that point/radius
     * trilaterates a masked `v.geoPoint()` column to geohash precision.
     *
     * Unlike `assertIndexFieldsAllowed`, this guards the index's DECLARED fields —
     * it needs `indexFields`, the per-table, per-KIND index→fields map: the one the
     * engine's writer derives from its schema, or the app's
     * {@link MaskOptions.indexFields} override. The caller passes its own `kind` — one of
     * `"index" | "geo" | "rank"`, the same vocabulary `@lunora/shard-engine`'s
     * `IndexUseHook` already uses — because the engine resolves `withIndex` /
     * `withGeoIndex` / rank reads in THREE SEPARATE namespaces
     * (`tableDefinition.indexes` / `.geoIndexes` / `.rankIndexes`), so the same
     * index NAME can legally denote a different index per kind. Looking up only
     * `[tableName][indexName]` on a flat map would let one kind's fields shadow
     * another's for a colliding name — checking the wrong index's fields instead
     * of refusing the read — which is exactly the bug this kind parameter
     * closes. Fails CLOSED whenever the map has no entry for the
     * table/kind/index being read — no map on the writer, or a partial override —
     * because an index it cannot see the fields of is one it cannot
     * clear (a name the schema does not declare cannot be read anyway, so refusing
     * it here costs nothing). A KNOWN index (of the CALLER'S kind) whose declared
     * fields intersect the masked column set throws.
     */
    const assertIndexDeclarationAllowed = (tableName: string, indexName: string, method: string, kind: "geo" | "index" | "rank"): void => {
        const columns = perTable.get(tableName);

        // A policy entry with no columns masks nothing, so no index over the table can carry a hidden value.
        if (!columns || Object.keys(columns).length === 0) {
            return;
        }

        const derivedFields = indexFields.derived?.[tableName]?.[kind]?.[indexName];
        // A supplied map is the one consulted for WHICH indexes are known, so a partial one still refuses what it omits.
        const declaredFields = indexFields.override === undefined ? derivedFields : indexFields.override[tableName]?.[kind]?.[indexName];

        // Refusing here, not passing, is what keeps the cursor leak closed: see the module docblock.
        if (!declaredFields) {
            const indexLabel = kind === "index" ? "index" : `${kind} index`;

            throw new LunoraError(
                "MASK_UNSUPPORTED",
                indexFields.override
                    ? `${method}() reading masked table "${tableName}" via ${indexLabel} "${indexName}" cannot be checked because the index map has no ${indexLabel} of that name for the table: check the name, and if you pass an indexFields override, build it with indexFieldsFromSchema(schema)`
                    : `${method}() reading masked table "${tableName}" via index "${indexName}" cannot be checked because mask() has no declaration for it: pass indexFields — mask(policies, { indexFields: indexFieldsFromSchema(schema) })`,
            );
        }

        // The writer's own derivation is authoritative about what the index orders by, so a stale or wrong override can
        // add fields to the check but never remove one: a page cursor over the index carries the engine's sort key.
        const offending = [...declaredFields, ...(derivedFields ?? [])].find((field) => isMaskedField(columns, field));

        if (offending !== undefined) {
            throw new LunoraError(
                "MASK_UNSUPPORTED",
                `${method}() reading "${tableName}" via index "${indexName}" would order rows by masked column "${offending}" — use an index whose declared fields are all unmasked, or unmask the column`,
            );
        }
    };

    /**
     * Wrap a `query()` reader so every terminal read (`collect` / `first` /
     * `unique` / `take` / `paginate`) masks its rows, and every chainable
     * refinement (`filter` / `order` / `withIndex` / `withSearchIndex`) returns a
     * reader that is still masked.
     */
    const wrapReader = (reader: TableReaderLike, columns: MaskColumns<Context>, tableName: string): TableReaderLike => {
        return {
            // The spread-free literal must re-declare EVERY reader member; the
            // public `TableReader` type promises lazy iteration (`types.ts`) and
            // the raw + RLS readers deliver it — omitting it here made
            // `for await` throw only on masked tables. Rows are masked exactly
            // like every other terminal.
            // eslint-disable-next-line generator-star-spacing -- prettier owns this spacing and formats it as `async *[…]`; the rule wants `async* […]`, and prettier runs last
            async *[Symbol.asyncIterator]() {
                for await (const row of { [Symbol.asyncIterator]: () => reader[Symbol.asyncIterator]() }) {
                    yield maskRow(row, columns, context);
                }
            },
            collect: async () => {
                const rows = await reader.collect();

                return rows.map((row) => maskRow(row, columns, context));
            },
            // SECURITY (geo-distance oracle): `score` carries no column value — the
            // FTS half of this pair is already closed off upstream, because
            // `.search(field, …)` NAMES its column and `assertIndexFieldsAllowed`
            // (below, via `withSearchIndex`) throws `MASK_UNSUPPORTED` before a
            // search over a masked field ever runs, so a returned `score` can only
            // ever reflect a non-masked field. `score` therefore passes through in
            // the clear, same reasoning that lets `count`/`rank` pass through the
            // mask wrapper below.
            //
            // `distanceMeters`, in contrast, IS a value oracle: `withGeoIndex`'s
            // `.near(point, radius)` builder names no column (there is nothing for
            // `assertIndexFieldsAllowed` to guard), so a caller can run a geo query
            // against a table with a masked `v.geoPoint()` column, see the
            // `document`'s location masked to `null`, and still receive the EXACT
            // haversine distance from their probe point to the hidden coordinate.
            // Three such probes trilaterate the masked point exactly. This module
            // cannot tell from a geo read's callback whether the queried index is
            // built over a masked column, so — like a throwing `MaskFn` — it fails
            // closed: `distanceMeters` is withheld on every row returned by a
            // masked table's `collectWithScores()`, regardless of which column is
            // masked. The `withGeoIndex` declaration guard refuses the read when
            // the index map proves the geo field itself is masked; this
            // null-out is the always-on floor for the reads that guard lets through.
            // We don't throw here outright: this wrapper can't tell whether the geo
            // field specifically is masked vs. some unrelated masked column on the
            // same table, and throwing would break geo scoring for every masked
            // table rather than just the vulnerable ones. Nulling `distanceMeters`
            // degrades gracefully instead — the geo query still runs and returns
            // rows, only the distance is withheld.
            collectWithScores: async () => {
                const rows = await reader.collectWithScores();

                return rows.map((row): ScoredDocument => {
                    const document = maskRow(row.document, columns, context);

                    if ("distanceMeters" in row) {
                        // eslint-disable-next-line unicorn/no-null -- fail closed: withhold the geo-distance oracle, mirrors the null sentinel used elsewhere in this file
                        return { distanceMeters: null, document };
                    }

                    return { document, score: row.score };
                });
            },
            // SECURITY (value oracle): the predicate must see the MASKED row, not
            // the raw stored row — otherwise a caller can `.filter(d => d.ssn ===
            // guess)` to read the value the mask hides. Masking before the
            // predicate keeps filtering on non-masked columns working while
            // redacting masked cells the predicate can observe.
            filter: (predicate) =>
                wrapReader(reader.filter(carryWhere(predicate, (document) => predicate(maskRow(document, columns, context)), columns)), columns, tableName),
            first: async () => {
                const row = await reader.first();

                // eslint-disable-next-line unicorn/no-null -- mirrors the reader's `null` empty sentinel
                return row ? maskRow(row, columns, context) : null;
            },
            order: (direction) => wrapReader(reader.order(direction), columns, tableName),
            paginate: async (options) => maskPage(await reader.paginate(options), columns, context),
            take: async (limit) => {
                const rows = await reader.take(limit);

                return rows.map((row) => maskRow(row, columns, context));
            },
            unique: async () => {
                const row = await reader.unique();

                // eslint-disable-next-line unicorn/no-null -- mirrors the reader's `null` empty sentinel
                return row ? maskRow(row, columns, context) : null;
            },
            // SECURITY (value oracle): reject before delegating when the range /
            // search references a masked column — an index range or search term
            // over a masked column is the same value oracle as a masked-column
            // `where`, so it must fail closed (see `assertIndexFieldsAllowed`).
            // Reads over NON-masked columns pass through and still mask output.
            withIndex: (indexName, range) => {
                // Declared-fields guard FIRST: it closes the BARE scan (no `range`),
                // which the callback-recorder just below can't see — see the guard
                // function's own docblock, above `wrapDatabase`.
                assertIndexDeclarationAllowed(tableName, indexName, "withIndex", "index");
                assertIndexFieldsAllowed(range, columns, tableName, "withIndex");

                return wrapReader(reader.withIndex(indexName, range), columns, tableName);
            },
            withSearchIndex: (indexName, search) => {
                assertIndexFieldsAllowed(search, columns, tableName, "withSearchIndex");

                return wrapReader(reader.withSearchIndex(indexName, search), columns, tableName);
            },
            // A geo query's builder (`.near`/`.within`) exposes no column name, so
            // there's no masked-column VALUE oracle to guard here. But it IS a
            // POSITION oracle: `withGeoIndex(name, q => q.near(point, radius))`
            // returns rows sorted by distance from the caller's own point, and a
            // geo index has no unmasked-prefix escape the way a multi-column
            // index does — so the same `assertIndexDeclarationAllowed` guard that
            // closes the bare-`withIndex`/rank position oracle applies here too,
            // keyed off the geo index's declared field (see
            // `indexFieldsFromSchema`).
            withGeoIndex: (indexName, build) => {
                assertIndexDeclarationAllowed(tableName, indexName, "withGeoIndex", "geo");

                return wrapReader(reader.withGeoIndex(indexName, build), columns, tableName);
            },
        };
    };

    /** Fail an analytical reduction closed when it touches a masked column on `tableName`. */
    const assertReductionAllowed = (tableName: string, fields: ReadonlyArray<string | undefined>, method: string): void => {
        const columns = perTable.get(tableName);

        if (!columns) {
            return;
        }

        const offending = fields.find((field): field is string => typeof field === "string" && isMaskedField(columns, field));

        if (offending !== undefined) {
            throw new LunoraError("MASK_UNSUPPORTED", `${method}() over masked column "${offending}" on "${tableName}" is not supported`);
        }
    };

    /**
     * Every column name masked on ANY table in this policy set.
     *
     * The scope a `where` is checked against once it leaves the root table. A
     * relation hop (`with: { author: { where: … } }`, or an `is`/`some`/… node)
     * filters the RELATION's table, and this middleware has no schema →
     * relation → target-table map to resolve which one that is. So it fails
     * closed against the union: a masked column name is refused wherever it
     * appears below the root, whichever masked table declared it.
     *
     * ponytail: over-broad by exactly the collisions — a relation `where` on an
     * unmasked table that happens to share a masked column NAME is refused too.
     * Narrow it by threading a relation→table map (like `MaskOptions.indexFields`
     * does for indexes) if a real app hits that.
     */
    const maskedAnywhere = new Set<string>();

    for (const columns of perTable.values()) {
        for (const column of Object.keys(columns)) {
            maskedAnywhere.add(column);
        }
    }

    /**
     * The masked-column set a ROOT-level `where`/`orderBy` on `tableName` is
     * checked against: that table's own masked columns, or nothing when the root
     * table carries no policy — an unmasked root still descends into
     * {@link maskedAnywhere} at its relation nodes.
     */
    const rootScope = (tableName: string): ReadonlySet<string> => {
        const columns = perTable.get(tableName);

        return columns ? new Set(Object.keys(columns)) : new Set<string>();
    };

    /**
     * SECURITY (value oracle): masking only redacts OUTPUT values — it does not
     * stop a caller filtering by a masked column. `findMany({ where: { ssn: { eq:
     * X } } })` (row present ⇒ value confirmed) or a range predicate lets a caller
     * binary-search the exact value the mask is meant to hide. Fail closed — like
     * `assertReductionAllowed` does for aggregate/groupBy — when a client `where`
     * references a masked column. `baseWhere` is a CALLER-reachable field on the
     * public `count`/query args (it reaches the SQL predicate via `mergeWhere`),
     * so it is routed through this same guard too — it is not a server-only field.
     *
     * The oracle is NOT confined to the root table. The engine honours a per-hop
     * `where` on a relation predicate (`{ author: { is: { ssn: … } } }`) and on a
     * `with` hop (`{ with: { author: { where: { ssn: … } } } }`) — both filter the
     * RELATED table, and a present/absent child answers the same guess a root
     * filter would while the returned column is dutifully `null`. So this runs at
     * EVERY depth, and it runs even when the root table itself is unmasked (a
     * `posts` read reaching a masked `users` used to get zero `where` checks).
     */
    const assertWhereAllowed = (tableName: string, where: unknown, method: string): void => {
        if (maskedAnywhere.size === 0 || where === undefined) {
            return;
        }

        assertWhereScope(where, rootScope(tableName), maskedAnywhere, tableName, method);
    };

    /**
     * SECURITY (value oracle via sort order): masking rewrites OUTPUT cells but
     * preserves ROW ORDER, so `findMany({ orderBy: [{ ssn: "asc" }] })` returns
     * masked cells sorted by the true hidden value — a sort/binary-search/relative-
     * rank oracle across pages. Fail closed when an `orderBy` entry references a
     * masked column, mirroring `assertWhereAllowed` and the index-reader guard
     * (`order()` over a masked `withIndex` already throws). `orderBy` is a
     * `Partial<Record<column, direction | { sort, nulls }>>[]`, so each entry's keys
     * are the ordered columns.
     *
     * `scope` is the masked-column set this level is checked against — the same
     * split `assertWhereScope` makes: {@link rootScope} at the root, and
     * {@link maskedAnywhere} for a `with` hop, whose sort is the same oracle one
     * level down over a table this middleware cannot resolve.
     */
    const assertOrderByAllowed = (label: string, orderBy: unknown, scope: ReadonlySet<string>, method: string): void => {
        if (!Array.isArray(orderBy)) {
            return;
        }

        for (const entry of orderBy) {
            if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
                continue;
            }

            for (const field of Object.keys(entry as Record<string, unknown>)) {
                if (isMaskedField(scope, field)) {
                    throw new LunoraError("MASK_UNSUPPORTED", `${method}() ordering "${label}" by masked column "${field}" is not supported`);
                }
            }
        }
    };

    /**
     * SECURITY (value oracle via a relation hop): the relation loader honours a
     * per-hop `where`/`orderBy` on every `with` level. With `mask({ users: { ssn }
     * })`, `posts.findMany({ with: { author: { where: { ssn: { eq: guess } } } } })`
     * returns an `author` only when the guess is right — a binary-searchable
     * oracle over the very value the mask nulls out in the response. The root
     * table (`posts`) is unmasked, so the root guards never looked.
     *
     * Walk the whole `with` tree and fail closed on a masked column in any hop's
     * `where` or `orderBy`, against {@link maskedAnywhere} (see its docblock for
     * why the hop's real target table is not resolvable here). `_count` carries
     * relation names, not a predicate, so it is skipped.
     */
    const assertWithAllowed = (label: string, withInput: unknown, method: string): void => {
        if (maskedAnywhere.size === 0 || !withInput || typeof withInput !== "object" || Array.isArray(withInput)) {
            return;
        }

        for (const [relationName, hop] of Object.entries(withInput as Record<string, unknown>)) {
            if (relationName === "_count" || !hop || typeof hop !== "object" || Array.isArray(hop)) {
                continue;
            }

            const nested = hop as { orderBy?: unknown; where?: unknown; with?: unknown };
            const hopLabel = `${label}.${relationName}`;

            assertWhereScope(nested.where, maskedAnywhere, maskedAnywhere, hopLabel, method);
            assertOrderByAllowed(hopLabel, nested.orderBy, maskedAnywhere, method);
            assertWithAllowed(hopLabel, nested.with, method);
        }
    };

    /**
     * The whole caller-reachable read surface of `findMany`/`findFirst`/
     * `findFirstOrThrow`, in one place: both filters (`where` and the equally
     * caller-reachable `baseWhere`), the sort, and the `with` tree.
     *
     * The scalar readers deliberately get LESS than this, and the difference is
     * a property of their argument shapes, not an oversight:
     * `count`/`aggregate`/`groupBy` take a bare `where` (`aggregate`/`groupBy`
     * additionally route their column arguments through
     * `assertReductionAllowed`) — none of the three accepts an `orderBy` or a
     * `with`, so there is no sort oracle and no relation hop to walk. Should one
     * of them grow either argument, route it through here instead of widening
     * its own call site.
     */
    const assertReadArgsAllowed = (tableName: string, args: QueryArgs | undefined, method: string): void => {
        assertWhereAllowed(tableName, args?.where, method);
        assertWhereAllowed(tableName, args?.baseWhere, method);
        assertOrderByAllowed(tableName, args?.orderBy, rootScope(tableName), method);
        assertWithAllowed(tableName, args?.with, method);
    };

    /**
     * Narrow a `rank`/`rankBefore`/`rankPage` `options` argument (typed `unknown`
     * on `MaskDatabase` so the wrapper stays interchangeable across writers) to a
     * plain record, or `undefined` for anything else — mirrors `count`'s wrapper
     * narrowing above.
     */
    const asOptionsRecord = (value: unknown): Record<string, unknown> | undefined =>
        value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

    /**
     * SECURITY (value/presence oracle on rank reads): `rank`/`rankBefore`/
     * `rankPage` return no column value, but `where`/`baseWhere` are
     * caller-reachable on their options the same way they are on `findMany` —
     * `rank(table, index, { where: { ssn: { eq: guess } } })` is a presence
     * oracle, and combined with the returned ordinal it lets a caller binary-
     * search the hidden value's position among the masked-sorted set. Fail
     * closed exactly like `assertWhereAllowed` does for reads, before
     * delegating to `base`.
     */
    const assertRankWhereAllowed = (tableName: string, options: unknown, method: string): void => {
        const wrapper = asOptionsRecord(options);

        assertWhereAllowed(tableName, wrapper?.["where"], method);
        assertWhereAllowed(tableName, wrapper?.["baseWhere"], method);
        assertWithAllowed(tableName, wrapper?.["with"], method);
    };

    // A relation write copies a value between rows: a to-one `connect` stores the target's `references` value in
    // this row's key, and a to-many one stores this row's `references` value in each child. Both are read through
    // this middleware, so a masked key or referenced column would be stored as its masked form (a null or a hash
    // token), and a masked key would never match on `disconnect`. Writes pass through a mask untouched elsewhere,
    // so the relation is refused rather than let it corrupt stored data.
    const maskedColumnOf = (tableName: string, column: string): string | undefined =>
        Object.hasOwn(perTable.get(tableName) ?? {}, column) ? column : undefined;

    const guardedRelationWrites = (): MaskDatabase["relationWrites"] => {
        if (base.relationWrites === undefined) {
            return undefined;
        }

        const guarded: Record<string, Record<string, RelationWriteInfosLike[string]>> = {};

        for (const [tableName, infos] of Object.entries(base.relationWrites)) {
            guarded[tableName] = Object.fromEntries(
                Object.entries(infos).map(([name, info]) => {
                    // The key lives on this table for a to-one and on the target for a to-many; the referenced column is the other.
                    const [keyTable, referencedTable] = info.kind === "one" ? [tableName, info.table] : [info.table, tableName];
                    // A many-to-many link keeps both keys on the join table, and a masked one would never match on `disconnect`.
                    const masked = info.through
                        ? (maskedColumnOf(info.through.table, info.through.from) ?? maskedColumnOf(info.through.table, info.through.to))
                        : (maskedColumnOf(keyTable, info.field) ?? maskedColumnOf(referencedTable, info.references));

                    return [
                        name,
                        masked === undefined ? info : { ...info, refusal: `"${masked}" is masked for this caller, so its stored value cannot be copied` },
                    ];
                }),
            );
        }

        return guarded;
    };

    // Only the overrides: `copyDatabaseEntries` below supplies every other member from `base`.
    const wrapped = {
        relationWrites: guardedRelationWrites(),

        async deleteWhere(tableName, where, options) {
            assertWhereAllowed(tableName, where, "deleteMany({ where })");

            if (base.deleteWhere === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.deleteMany({ where }) is unavailable: this writer has no where-based delete`);
            }

            return base.deleteWhere(tableName, where, options);
        },

        // `applied` answers "did the stored row match `where`", so a masked column
        // in `where` is a value oracle exactly as in a read; the returned row is
        // masked like `get`'s.
        async patchIf(tableName, id, args) {
            assertWhereAllowed(tableName, args.where, "patchIf");

            if (base.patchIf === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.patchIf on "${tableName}" is unsupported: this writer has no conditional write`);
            }

            const result = await base.patchIf(tableName, id, args);
            const columns = perTable.get(tableName);

            return result.doc && columns ? { ...result, doc: maskRow(result.doc, columns, context) } : result;
        },

        async patchWhere(tableName, args, options) {
            assertWhereAllowed(tableName, args.where, "patchMany({ where })");

            if (base.patchWhere === undefined) {
                throw new LunoraError("INTERNAL", `ctx.db.${tableName}.patchMany({ where }) is unavailable: this writer has no where-based patch`);
            }

            return base.patchWhere(tableName, args, options);
        },

        aggregate(tableName, options) {
            assertReductionAllowed(tableName, [options.field], "aggregate");
            assertWhereAllowed(tableName, options.where, "aggregate");
            // The same oracle through the caller-reachable `baseWhere`, as in `count`.
            assertWhereAllowed(tableName, options.baseWhere, "aggregate");

            return base.aggregate(tableName, options);
        },

        count(tableName, whereOrArgs) {
            // A masked-column `where` is an existence/value oracle even through a
            // row-count (no value returned but presence leaks). `count(where)` may
            // pass a bare `where` or an args wrapper — unwrap the client `where`.
            const wrapper = asOptionsRecord(whereOrArgs);
            const where = wrapper && ("where" in wrapper || "baseWhere" in wrapper || "restrictsCounts" in wrapper) ? wrapper.where : whereOrArgs;

            assertWhereAllowed(tableName, where, "count");

            // `baseWhere` is in the public `count` args and reaches the SQL
            // predicate (`mergeWhere(baseWhere, where, scope)`), so a masked
            // column smuggled through it is the same oracle — guard it too.
            if (wrapper) {
                assertWhereAllowed(tableName, wrapper.baseWhere, "count");
            }

            return base.count(tableName, whereOrArgs);
        },

        async findFirst(tableName, args) {
            assertReadArgsAllowed(tableName, args, "findFirst");

            const row = await base.findFirst(tableName, withRelationMask(args));
            const columns = perTable.get(tableName);

            return row && columns ? maskRow(row, columns, context) : row;
        },

        async findFirstOrThrow(tableName, args) {
            assertReadArgsAllowed(tableName, args, "findFirstOrThrow");

            const row = await base.findFirstOrThrow(tableName, withRelationMask(args));
            const columns = perTable.get(tableName);

            return columns ? maskRow(row, columns, context) : row;
        },

        // `explain` returns no rows, but it compiles the same statement, and a relation filter is resolved
        // by reading the child table and inlining the matching ids into `params`. A filter on a masked
        // column would therefore be the same value oracle `findMany` refuses, so it gets the same guard.
        async explain(tableName, args) {
            assertReadArgsAllowed(tableName, args, "explain");

            return base.explain(tableName, args);
        },

        async findMany(tableName, args) {
            assertReadArgsAllowed(tableName, args, "findMany");

            const page = await base.findMany(tableName, withRelationMask(args));
            const columns = perTable.get(tableName);

            return columns ? maskPage(page, columns, context) : page;
        },

        async get(table, id) {
            // The unwrapped `base.get` reads the row, so the read itself is not masked.
            const row = await base.get(table, id);
            const columns = perTable.get(table);

            if (!row || !columns) {
                return row;
            }

            return maskRow(row, columns, context);
        },

        // Every row a traversal returns comes from a table the caller never
        // named, so it is masked exactly like a `with`-hydrated child: by
        // handing the walk the composed `relationMask` hook, which it applies
        // per hop with that hop's target table. Copying `base`'s entry would
        // otherwise publish an unmasked reader over the whole schema.
        related: base.related
            ? async (
                  start: Record<string, unknown>,
                  options?: { relationMask?: (table: string, rows: Record<string, unknown>[]) => Record<string, unknown>[] },
              ) => await (base.related as NonNullable<MaskDatabase["related"]>)(start, withRelationMask(options))
            : undefined,

        // Masks the seam's own result: copying `base`'s entry would otherwise expose
        // `base.lookupById` unmasked.
        async lookupById(id, expectedTable) {
            const located = await base.lookupById?.(id, expectedTable);

            if (!located) {
                // eslint-disable-next-line unicorn/no-null -- mirrors the seam's own `null`-for-absent contract
                return null;
            }

            const columns = perTable.get(located.tableName);

            return { row: columns ? maskRow(located.row, columns, context) : located.row, tableName: located.tableName };
        },

        groupBy(tableName, options) {
            assertReductionAllowed(tableName, [...options.by, options.agg?.field], "groupBy");
            assertWhereAllowed(tableName, options.where, "groupBy");
            assertWhereAllowed(tableName, options.baseWhere, "groupBy");

            return base.groupBy(tableName, options);
        },

        query(tableName) {
            const reader = base.query(tableName);
            const columns = perTable.get(tableName);

            return columns ? wrapReader(reader, columns, tableName) : reader;
        },

        async rank(tableName, indexName, options) {
            assertRankWhereAllowed(tableName, options, "rank");
            assertIndexDeclarationAllowed(tableName, indexName, "rank", "rank");

            return base.rank(tableName, indexName, options);
        },

        async rankPage(tableName, indexName, options) {
            assertRankWhereAllowed(tableName, options, "rankPage");
            assertIndexDeclarationAllowed(tableName, indexName, "rankPage", "rank");

            const page = await base.rankPage(tableName, indexName, options);
            const columns = perTable.get(tableName);

            return columns ? maskPage(page, columns, context) : page;
        },

        // `rankBefore`/`rankPageRows` are the two optional methods (the D1 twin omits both) — see `optionalWriterOverride`.
        ...optionalWriterOverride("rankBefore", baseRankBefore, (rankBefore) => (tableName: string, indexName: string, options: unknown) => {
            assertRankWhereAllowed(tableName, options, "rankBefore");
            assertIndexDeclarationAllowed(tableName, indexName, "rankBefore", "rank");

            return rankBefore(tableName, indexName, options);
        }),
        ...optionalWriterOverride("rankPageRows", baseRankPageRows, (rankPageRows) => async (tableName: string, indexName: string, options: unknown) => {
            assertRankWhereAllowed(tableName, options, "rankPageRows");
            assertIndexDeclarationAllowed(tableName, indexName, "rankPageRows", "rank");

            const result = await rankPageRows(tableName, indexName, options);
            const columns = perTable.get(tableName);

            return columns
                ? {
                      ...result,
                      rows: result.rows.map((row) => {
                          return { ...row, doc: maskRow(row.doc, columns, context) };
                      }),
                  }
                : result;
        }),
    } as MaskDatabase;

    // SECURITY: the generated runtime glues a per-table facade
    // (`ctx.db.users.findMany(...)`) onto `ctx.db`, bound to the UNWRAPPED
    // writer. Copied as they stand, those raw-bound accessors would let a table's
    // facade read around the mask, so `copyDatabaseEntries` re-binds them through
    // the wrapped writer using the SAME `bindTableFacade` codegen emits, so the
    // two can't drift.
    //
    // EVERY facade entry is re-bound, not just the masked tables'. A read of an
    // UNMASKED root reaches a masked column two ways — a `with` hop or a
    // relation predicate hydrates the masked child (`relationMask` is what
    // redacts it), and a per-hop `where`/`orderBy` on that child is the value
    // oracle `assertWithAllowed` closes. Both live on the wrapper, so
    // `ctx.db.posts.findMany({ with: { author: … } })` under
    // `mask({ users: { ssn } })` served the child's `ssn` in the clear while
    // `ctx.db.findMany("posts", …)` refused it. Which unmasked tables can reach
    // a masked one is exactly the relation→table map this middleware does not
    // have (see `maskedAnywhere`), so the condition is the same fail-closed one
    // every guard uses: any mask at all ⇒ re-bind everything. Codegen binds all
    // facade entries — `.global()` D1 tables included — through the one shard
    // ctx-db, so re-binding cannot send a read to the wrong backend.
    copyDatabaseEntries(wrapped, base, maskedAnywhere.size > 0);

    const relationGate = (base as unknown as Record<PropertyKey, unknown>)[RLS_RELATION_GATE_SYMBOL];

    if (relationGate !== undefined) {
        // Non-enumerable for the reason the guard gives: the next wrapper republishes this one by copying its enumerable entries.
        Object.defineProperty(wrapped, RLS_RELATION_GATE_SYMBOL, { configurable: true, enumerable: false, value: relationGate, writable: false });
    }

    return wrapped;
};

/**
 * Procedure-builder middleware. Apply per-request via `.use(mask(policies))`.
 * Closes over the policy map at builder-construction time; resolves identity +
 * the `bypass` decision per call against the live ctx.
 *
 * IMPORTANT: a mask is in scope only for procedures whose builder chain
 * includes this middleware — opt-in, never global (the same invariant as RLS).
 */

/** Columns the engine adds to every row; they are not in a table's declared shape and are never renamed. */
const SYSTEM_COLUMNS: ReadonlySet<string> = new Set(["_commitSeq", "_creationTime", "_id"]);

/**
 * SECURITY: a policy keyed on a name the schema does not hold covers nothing. After a `.renamedFrom()` rename the stored
 * values moved to the new name, so a mask still written for the old one would return every value in the clear under the
 * new one, with no error anywhere. Naming the unknown table or column here turns that silence into a refusal. The
 * engine's own columns are not part of a table's shape and are never renamed, so they pass; a user column that merely
 * starts with an underscore does not.
 */
const assertPoliciesMatchSchema = <Context>(perTable: ReadonlyMap<string, MaskColumns<Context>>, schemaColumns: SchemaColumns): void => {
    for (const [tableName, columns] of perTable) {
        const known = Object.hasOwn(schemaColumns, tableName) ? schemaColumns[tableName] : undefined;

        if (known === undefined) {
            throw new LunoraError(
                "MASK_UNSUPPORTED",
                `mask() has a policy for table "${tableName}", which the schema does not declare: values the policy was written for would be returned unmasked. If the table was renamed (\`.renamedFrom()\`), key the policy on its new name.`,
            );
        }

        for (const column of Object.keys(columns)) {
            if (!SYSTEM_COLUMNS.has(column) && !known.includes(column)) {
                throw new LunoraError(
                    "MASK_UNSUPPORTED",
                    `mask() has a policy for column "${tableName}.${column}", which the schema does not declare: values the policy was written for would be returned unmasked. If the column was renamed (\`.renamedFrom()\`), key the policy on its new name.`,
                );
            }
        }
    }
};

const mask = <Context extends MaskContextIn = MaskContextIn>(
    policies: MaskPolicies<Context>,
    options: MaskOptions<Context> = {},
): PolicyMiddleware<Omit<Context, "db">> => {
    const perTable = new Map<string, MaskColumns<Context>>(Object.entries(policies));
    const rolePermissions = indexRolePermissions(options.roles);
    // The writer shares one map per schema, so one successful check covers every later request on it.
    const checkedAgainst = new WeakSet<object>();

    const middleware: PolicyMiddleware<Omit<Context, "db">> = async ({ ctx, next }) => {
        // The policies were typed against their own `Context`; the procedure
        // context is the runtime object they are evaluated with.
        const context = ctx as unknown as Context;
        const maskContext: MaskContext<Context> = { auth: await resolvePolicyAuth(context.auth ?? {}, rolePermissions), ctx: context };
        const { schemaColumns } = context.db;

        // Before `bypass`: a stale name is a defect whoever the caller is, and the one bypassing it is the one who would not notice.
        if (schemaColumns !== undefined && !checkedAgainst.has(schemaColumns)) {
            assertPoliciesMatchSchema(perTable, schemaColumns);
            checkedAgainst.add(schemaColumns);
        }

        // Procedure-wide escape hatch: a privileged caller sees raw values, so
        // we forward the unwrapped ctx untouched (no wrap, no facade rebind).
        //
        // SECURITY: narrowed to the exact `true`, like every sibling gate
        // (`rls`'s `decision === true`, `storageRules`' `rule.when(...) === true`,
        // `http-storage`'s serve authorizer, the runtime's `grants`). `bypass` is
        // DECLARED to answer a boolean but it is app code, and the canonical
        // mistake — `bypass: ({ auth }) => auth.identity?.role`, the `.can(...)` or
        // `=== "admin"` forgotten — hands back a TRUTHY string. Evaluated by
        // truthiness that skipped the whole mask for every caller whose claim was
        // merely present, serving `ssn` / `email` / `hashedPassword` raw with no
        // error and nothing in the logs. This is the one direction that must fail
        // closed: a weird value now masks rather than unmasks.
        if (options.bypass?.(maskContext) === true) {
            return next();
        }

        // An explicit map decides which indexes are known (a partial one keeps refusing the ones it omits), but the
        // writer's own map is still consulted for the fields of a known index. Read per request, because a stacked
        // mask or an RLS wrapper hands this one a copy of the writer, and the copy still carries the engine's map.
        const wrapped = wrapDatabase<Context>(context.db, perTable, maskContext, { derived: context.db.indexFields, override: options.indexFields });
        const extension: Record<string, unknown> = { db: wrapped };
        const { orm } = context as { orm?: unknown };

        if (orm !== null && typeof orm === "object") {
            // `wrapped` carries the re-bound masked-table facade entries, so
            // rebuilding the orm over it routes `ctx.orm.query` reads through the
            // same mask. Same shared `bindOrm` codegen uses.
            extension.orm = bindOrm(wrapped as unknown as Record<string, FacadeEntry>);
        }

        // `ctx.vectors` holds the same rows' ids and metadata columns, mirrored by the write sync, so a search would
        // return a redacted column raw. Re-bound to take metadata from the masked row (mask() left vectors out of
        // its readers before this).
        const vectors = scopeVectors((context as { vectors?: unknown }).vectors, wrapped, {
            maskedColumns: (table) => new Set(Object.keys(perTable.get(table) ?? {})),
        });

        if (vectors !== undefined) {
            extension.vectors = vectors;
        }

        return next({ ctx: extension });
    };

    // Surface the masked table→column NAMES on the middleware so the
    // procedure builder can hoist them onto the registered function
    // (`fn.maskedTables`) — see `policy-tag.ts` for why nothing downstream of
    // this tag ever sees the strategies/closures, and why the shape/mask
    // fail-closed check (plan 208) reads codegen's static discovery instead
    // of this tag at runtime.
    const columns = new Map<string, ReadonlySet<string>>();

    for (const [table, strategies] of perTable) {
        columns.set(table, new Set(Object.keys(strategies)));
    }

    // The explainer asks whether this mask wraps ctx.db for the caller it explains, which only the bypass
    // answers. Called on `options`, as the middleware calls it, so a bypass that reads `this` agrees.
    const bypass: Extract<ExplainLayer, { kind: "mask" }>["bypass"] =
        options.bypass === undefined ? undefined : (context) => options.bypass?.(context as unknown as MaskContext<Context>) === true;

    tagExplainLayers(middleware, [{ bypass, columns, kind: "mask", roles: options.roles ?? [] }]);

    return tagMaskMiddleware(middleware, { columns });
};

export { assertWhereScope, mask };
export type { MaskDatabase };
