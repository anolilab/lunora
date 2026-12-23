/**
 * Schema-independent type machinery for the generated data model.
 *
 * `@lunora/codegen` emits `lunora/_generated/dataModel.ts` with the
 * schema-specific pieces (the per-table `Doc_*` / `Insert_*` interfaces, the
 * `DataModel` / `Relations` / index-name maps) and then binds the generics
 * below to them. Everything here is identical for every project, so it lives
 * in the shipped package rather than in generated output — evolving the query
 * DSL or the table-facade API no longer regenerates a single line of a user's
 * `_generated` directory.
 *
 * The generics are parameterized over the generated maps:
 * - `DM`   — `DataModel`: table name → document type
 * - `IM`   — `InsertModel`: table name → insert shape
 * - `REL`  — `Relations`: table name → relation-descriptor map
 * - `RANK` — `RankIndexNamesByTable`: table name → declared rank-index names
 * - `SEARCH` — `SearchIndexNamesByTable`: table name → declared search-index names
 * - `GLOBAL` — the names of the `.global()` tables, `never` when there are none
 *
 * Relation descriptors are matched structurally (`{ __relationKind; __target }`)
 * so this module needs no reference to the project-local `OneRelation` /
 * `ManyRelation` aliases the codegen still emits.
 */

/**
 * A value stored as a plain JS object: not a scalar (an `Id<T>` is a branded string, which is an `object` to
 * TypeScript but has no keys worth offering), an array, a date, bytes, a bigint or a function.
 */
type IsPlainObject<V> = V extends string | number | boolean | bigint | symbol
    ? false
    : V extends ReadonlyArray<unknown>
      ? false
      : V extends Date | Uint8Array | ArrayBuffer | bigint | ((...arguments_: never[]) => unknown)
        ? false
        : V extends object
          ? true
          : false;

/** The dotted paths below an object, to three steps. */
type SubPaths<V, Depth extends unknown[]> = Depth["length"] extends 3
    ? never
    : [IsPlainObject<V>] extends [true]
      ? { [K in keyof V & string]-?: K | `${K}.${SubPaths<NonNullable<V[K]>, [...Depth, 0]>}` }[keyof V & string]
      : never;

/** The type at the end of dotted path `P` below `V`. */
type PathValue<V, P extends string> = P extends `${infer Head}.${infer Rest}`
    ? Head extends keyof V
        ? PathValue<NonNullable<V[Head]>, Rest>
        : never
    : P extends keyof V
      ? V[P]
      : never;

/**
 * Every dotted path into an object-valued column of `Doc` (`"profile.address.city"`), at most four segments
 * counting the column. A column that is not a plain object contributes none.
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `Doc` mirrors the public Doc<T> naming; this name is rendered in the API snapshot
type ColumnPaths<Doc> = {
    [K in keyof Doc & string]-?: [IsPlainObject<NonNullable<Doc[K]>>] extends [true] ? `${K}.${SubPaths<NonNullable<Doc[K]>, []>}` : never;
}[keyof Doc & string];

/** The type at the end of a {@link ColumnPaths} path. */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `Doc` mirrors the public Doc<T> naming; this name is rendered in the API snapshot
type DocPathValue<Doc, P extends string> = P extends `${infer Column}.${infer Rest}`
    ? Column extends keyof Doc
        ? PathValue<NonNullable<Doc[Column]>, Rest>
        : never
    : never;

type ScalarLeaf = boolean | number | string | null | undefined;

/** The dotted paths into an object column that end at a string, number or boolean. */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `Doc` mirrors the public Doc<T> naming; this name is rendered in the API snapshot
type ScalarPaths<Doc> = { [P in ColumnPaths<Doc>]: [DocPathValue<Doc, P>] extends [ScalarLeaf] ? P : never }[ColumnPaths<Doc>];

/**
 * `where` keys that reach into an object column: `{ "profile.plan": "pro" }`. Only paths that end at a string,
 * number or boolean are offered — an object, array, date, bigint or bytes leaf has no single SQL comparison.
 *
 * `unknown` (the identity for `&`) when there are none, never `{}`: intersecting with an empty object type
 * switches off the weak-type check that rejects a `where` key naming nothing.
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `Doc` mirrors the public Doc<T> naming; this name is rendered in the API snapshot
type PathWhere<Doc, Paths extends string = ScalarPaths<Doc>> = [Paths] extends [never]
    ? unknown
    : { [P in Paths]?: DocPathValue<Doc, P> | WhereOperators<DocPathValue<Doc, P>> };

/** `patch` keys that set one value inside an object column, keeping its siblings: `{ "profile.plan": "pro" }`. */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `Doc` mirrors the public Doc<T> naming; this name is rendered in the API snapshot
type PathPatch<Doc, Paths extends string = ColumnPaths<Doc>> = [Paths] extends [never] ? unknown : { [P in Paths]?: DocPathValue<Doc, P> };

/** `null` for a column a stored document may lack: patching it `null` removes the field. */
type UnsetFor<Stored, K> = K extends keyof Stored ? (undefined extends Stored[K] ? null : never) : never;

/**
 * The relation-predicate portion of {@link WhereOf}: each declared relation on
 * `T` contributes a kind-dispatched node — `one` → `{ is?; isNot? }`, `many` →
 * `{ some?; none?; every? }` — whose inner type is the target table's own
 * relation-aware `where` (so multi-hop predicates type-check inside-out).
 *
 * `unknown` (the identity for `&`) for a table with no relations, never `{}`: intersecting with an empty object
 * type switches off the weak-type check that rejects a Promise, a Date or a misspelt column.
 */
type RelationWhere<DM, REL extends Record<keyof DM, object>, T extends keyof DM> = [keyof REL[T]] extends [never]
    ? unknown
    : {
          [K in keyof REL[T]]?: REL[T][K] extends { __relationKind: "one"; __target: infer Target extends keyof DM }
              ? OneRelationWhere<WhereOf<DM, REL, Target>>
              : REL[T][K] extends { __relationKind: "many"; __target: infer Target extends keyof DM }
                ? ManyRelationWhere<WhereOf<DM, REL, Target>>
                : never;
      };

/** The nested `with` sub-argument inside a relation's with-value, or `{}`. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the identity element of the with-arg intersections; `object` changes inference
type NestedWithArgument<WK> = WK extends { with: infer NW } ? NW : {};

/** The nested `select` tuple inside a relation's with-value, or `undefined` (no projection). */
type NestedSelectArgument<WK> = WK extends { select: infer S } ? S : undefined;

/**
 * Resolve a single relation descriptor + its with-value to the loaded type,
 * threading the nested `select` tuple into the projected child shape (the 5th
 * `LoadWith` arg) so `with: { author: { select: ["name"] } }` narrows the loaded
 * `author` to the selected columns + system fields.
 */
type LoadRelation<DM, REL extends Record<keyof DM, object>, R, WK> = R extends { __relationKind: "one"; __target: infer Target extends keyof DM }
    ? LoadWith<DM, REL, Target, NestedWithArgument<WK>, NestedSelectArgument<WK>> | null
    : R extends { __relationKind: "many"; __target: infer Target extends keyof DM }
      ? LoadWith<DM, REL, Target, NestedWithArgument<WK>, NestedSelectArgument<WK>>[]
      : never;

/** The relation keys of `W` that were actually requested (not `false`/`undefined`). */
type LoadedRelations<DM, REL extends Record<keyof DM, object>, T extends keyof DM, W> = {
    [K in keyof W as K extends keyof REL[T] ? (W[K] extends false | undefined ? never : K) : never]: K extends keyof REL[T]
        ? LoadRelation<DM, REL, REL[T][K], W[K]>
        : never;
};

/** The `_count` projection of `W`, if any. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the identity element of the with-arg intersections; `object` changes inference
type LoadedCount<W> = W extends { _count: infer C } ? { _count: { [K in keyof C]: number } } : {};

/** System columns a `select` projection always retains, so cursors and by-id reuse keep working. */
type SelectAlwaysKeep<DM, T extends keyof DM> = ("_creationTime" | "_id") & keyof DM[T];

/**
 * `DM[T]` narrowed to the columns named by a `select` tuple `S` (plus the system
 * fields). `undefined` (the default — no `select`) keeps the full document.
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `Doc` mirrors the public Doc<T> naming; this name is rendered in the API snapshot
type ProjectDoc<DM, T extends keyof DM, S> =
    S extends ReadonlyArray<infer K> ? (K extends keyof DM[T] ? Pick<DM[T], (K & keyof DM[T]) | SelectAlwaysKeep<DM, T>> : DM[T]) : DM[T];

/**
 * An atomic update for a number column, applied to the value the row holds when the
 * write runs: `{ increment: 1 }`, `{ decrement: 1 }`, `{ multiply: 2 }`, `{ divide: 2 }`.
 * The column must already hold a finite number; a result that is not finite is rejected.
 */
type NumberFieldOperator =
    | { decrement: number; divide?: never; increment?: never; multiply?: never }
    | { decrement?: never; divide: number; increment?: never; multiply?: never }
    | { decrement?: never; divide?: never; increment: number; multiply?: never }
    | { decrement?: never; divide?: never; increment?: never; multiply: number };

/** An atomic update for a boolean column: `{ toggle: true }` flips the stored value. */
interface BooleanFieldOperator {
    toggle: true;
}

/**
 * The operator a column of type `T` takes: arithmetic when `T` is exactly `number` (so a literal union
 * such as `1 | 2` is out — the result could leave the set — and so is `number | string`, which the
 * store does not treat as a number column), `{ toggle: true }` when it is exactly `boolean`.
 */
type OperatorFor<T> = [T] extends [number]
    ? [number] extends [T]
        ? NumberFieldOperator
        : never
    : [T] extends [boolean]
      ? [boolean] extends [T]
          ? BooleanFieldOperator
          : never
      : never;

/** The foreign-key columns of a table's to-one relations — the keys a nested `connect` supplies. */
// eslint-disable-next-line unicorn/prevent-abbreviations -- `RelT` (a relation map) is rendered in the API snapshot; renaming changes it
type OneRelationFields<RelT> = {
    [K in keyof RelT]: RelT[K] extends { __field: infer Field extends string; __relationKind: "one" } ? Field : never;
}[keyof RelT];

/**
 * The `where` operand for one column. An optional column reads back absent, never `null`, yet it is stored as SQL NULL,
 * so `null` is how a filter asks for "not set" (`IS NULL`, as `isNull: true` does).
 */
export type ColumnWhere<TValue> = undefined extends TValue ? TValue | WhereOperators<TValue | null> | null : TValue | WhereOperators<TValue>;

/** A branded id for table `TName`. Structurally a `string` at runtime. */
export type Id<TName extends string> = string & { readonly __table: TName };

/** Field-level operators for the typed `where` DSL (see `@lunora/do`'s compiler). */
export interface WhereOperators<T> {
    contains?: string;
    eq?: T;
    gt?: T;
    gte?: T;
    in?: T[];
    isNull?: boolean;
    lt?: T;
    lte?: T;
    ne?: T;
    notIn?: T[];
}

/** A typed `where` tree over a document's columns. */
export type Where<TDocument> = PathWhere<TDocument> & {
    [K in keyof TDocument]?: ColumnWhere<TDocument[K]>;
} & {
    AND?: Where<TDocument>[];
    NOT?: Where<TDocument>;
    OR?: Where<TDocument>[];
};

/**
 * One ordering entry; `orderBy` is an ordered list. `{ field: "asc" | "desc" }` sorts NULLs first
 * ascending and last descending. `{ field: { sort: "desc", nulls: "first" } }` places them yourself.
 *
 * A placement other than the default can change the query plan (see Pagination in the docs), so
 * measure a hot read. It has no effect on a column that cannot hold NULL. Keep the same `orderBy` for every page of a
 * paginated read, as a cursor is only valid against the ordering that minted it.
 */
export type OrderBy<TDocument> = Partial<Record<keyof TDocument | ScalarPaths<TDocument>, "asc" | "desc" | { nulls: "first" | "last"; sort: "asc" | "desc" }>>;

export interface QueryArgs<TDocument> {
    cursor?: null | string;
    limit?: number;
    orderBy?: OrderBy<TDocument>[];

    /**
     * Project each returned row down to these columns (plus the system fields
     * `_id`/`_creationTime`, always retained). Trims wire payload for wide rows;
     * relations requested via `with` are still attached. Reactivity is unaffected —
     * the engine still reads the whole row to track dependencies.
     */
    select?: ReadonlyArray<keyof TDocument & string>;
    where?: Where<TDocument>;
}

/**
 * A to-one relation predicate node. `is` matches rows whose related record
 * satisfies `W`; `isNot` matches rows whose related record fails `W` *or* has
 * no related record at all (a null/dangling FK) — Prisma's semantics.
 */
export interface OneRelationWhere<W> {
    is?: W;
    isNot?: W;
}

/**
 * A to-many relation predicate node. `some` ⇒ at least one related row matches
 * `W`; `none` ⇒ no related row matches (childless parents included); `every` ⇒
 * every *readable* related row matches (vacuously true for childless parents).
 */
export interface ManyRelationWhere<W> {
    every?: W;
    none?: W;
    some?: W;
}

/**
 * Relation-aware `where` tree — the column predicates of {@link Where} plus
 * Prisma-style relation predicates resolved by the `@lunora/do` pre-resolver.
 * `Where<DM[T]>` stays the column-only structural mirror for back-compat; the
 * table facade threads `REL` through this richer form.
 */
export type WhereOf<DM, REL extends Record<keyof DM, object>, T extends keyof DM> = PathWhere<DM[T]> &
    RelationWhere<DM, REL, T> & {
        [K in keyof DM[T]]?: ColumnWhere<DM[T][K]>;
    } & {
        AND?: WhereOf<DM, REL, T>[];
        NOT?: WhereOf<DM, REL, T>;
        OR?: WhereOf<DM, REL, T>[];
    };

/** {@link QueryArgs} with the relation-aware {@link WhereOf} `where` typing. */
export interface QueryArgsOf<DM, REL extends Record<keyof DM, object>, T extends keyof DM> {
    /** Read the authoritative copy, not a replica. Only a `.global()` D1 table can lag; shard-local reads are already authoritative. */
    consistency?: "primary";
    cursor?: null | string;

    /**
     * Pin the page's end to an earlier page's `continueCursor`, for reactive pagination: the read is
     * the fixed range `(cursor, endCursor]` under this call's `orderBy`, so a row inserted inside it
     * grows this page and the next page (starting at `endCursor`) is unchanged. The result is
     * `isDone: true`, echoes `endCursor` as `continueCursor`, and carries `splitCursor`.
     *
     * `limit` still caps the read. A range it cuts short answers `splitRequired: true`, and the
     * client splits it at `splitCursor`, so the rows past the cap come back in the second half. On
     * a `.global()` table a read with no `limit` is capped at 4096 rows the same way.
     */
    endCursor?: null | string;

    /**
     * Include soft-deleted rows (`.softDelete()` tables only). Default hides them;
     * `true` returns deleted rows alongside live ones. No effect on a table
     * without `.softDelete()`.
     */
    includeDeleted?: boolean;
    limit?: number;
    orderBy?: OrderBy<DM[T]>[];
    where?: WhereOf<DM, REL, T>;
}

export interface QueryPage<TDocument> {
    continueCursor: null | string;
    isDone: boolean;
    page: TDocument[];

    /**
     * Only on an `endCursor` read: the cursor of the page's midpoint row, `null` under two rows. Paging
     * `(cursor, splitCursor]` and `(splitCursor, endCursor]` reproduces the range in two halves.
     */
    splitCursor?: null | string;

    /**
     * Only on an `endCursor` read that `limit` (or the global read cap) cut short: the page holds
     * the first rows of its range, and splitting at `splitCursor` is the way to reach the rest.
     */
    splitRequired?: boolean;
}

/**
 * The `with` argument for table `T`: each relation can be `true` (load with no
 * refinements) or an object. `many` relations accept `where`/`orderBy`/`limit`/
 * `select` plus a nested `with`; `one` relations accept `select` + a nested
 * `with`. The reserved `_count` key requests per-relation aggregate counts.
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- public type name the generated dataModel binds as `WithArgOf`; renaming breaks codegen
export type WithArg<DM, REL extends Record<keyof DM, object>, T extends keyof DM> = {
    [K in keyof REL[T]]?: REL[T][K] extends { __relationKind: "many"; __target: infer Target extends keyof DM }
        ? boolean | (QueryArgs<DM[Target]> & { with?: WithArg<DM, REL, Target> })
        : REL[T][K] extends { __relationKind: "one"; __target: infer Target extends keyof DM }
          ? boolean | { select?: ReadonlyArray<keyof DM[Target] & string>; with?: WithArg<DM, REL, Target> }
          : never;
} & {
    _count?: { [K in keyof REL[T]]?: true };
};

/**
 * `Doc<T>` narrowed to exactly the relations requested in the with-arg `W` and,
 * when a `select` tuple `S` is supplied, to its projected columns. `S` defaults
 * to `undefined` so the 4-argument form (the codegen-emitted callers) keeps the
 * full document.
 */
export type LoadWith<DM, REL extends Record<keyof DM, object>, T extends keyof DM, W, S = undefined> = LoadedCount<W> &
    LoadedRelations<DM, REL, T, W> &
    ProjectDoc<DM, T, S>;

/** Reducer applied by an aggregate (`avg`/`count`/`max`/`min`/`sum`). */
export type AggregateOp = "avg" | "count" | "max" | "min" | "sum";

/** What an `op` reduces to: `min`/`max` over a text column keep the string; every other reducer is a number. */
export type AggregateValueOf<O extends AggregateOp = AggregateOp> = O extends "max" | "min" ? null | number | string : null | number;

/**
 * Query-options shape shared by every aggregate reader. The RLS-aware ctx
 * populates `baseWhere` so it composes here without a hard import.
 * `restrictsCounts: true` flips `count()` into a thrown `COUNT_RLS_UNSUPPORTED`
 * `LunoraError` rather than silently undercount.
 */
export interface RestrictableQueryOptions<TDocument> {
    baseWhere?: Where<TDocument>;
    restrictsCounts?: boolean;
    where?: Where<TDocument>;
}

/**
 * Relation-aware twin of {@link RestrictableQueryOptions}. The `@lunora/do`
 * pre-resolver now resolves relation predicates on the `count`/`aggregate`/
 * `groupBy` paths too (semijoin), so the typed surface threads `REL` through
 * `where`/`baseWhere` to match. `rank`/`rankPage` stay column-only — they use
 * `where` solely to pin a partition and fail closed on a relation predicate.
 */
export interface RestrictableQueryOptionsOf<DM, REL extends Record<keyof DM, object>, T extends keyof DM> {
    baseWhere?: WhereOf<DM, REL, T>;
    restrictsCounts?: boolean;
    where?: WhereOf<DM, REL, T>;
}

/** Args for `ctx.db.<table>.aggregate({ op, field?, where? })`. */
export interface TableAggregateOptions<TDocument, O extends AggregateOp = AggregateOp> extends RestrictableQueryOptions<TDocument> {
    field?: keyof TDocument & string;
    op: O;
}

/** Relation-aware twin of {@link TableAggregateOptions} (see {@link RestrictableQueryOptionsOf}). */
export interface TableAggregateOptionsOf<
    DM,
    REL extends Record<keyof DM, object>,
    T extends keyof DM,
    O extends AggregateOp = AggregateOp,
> extends RestrictableQueryOptionsOf<DM, REL, T> {
    field?: keyof DM[T] & string;
    op: O;
}

/** Args for `ctx.db.<table>.groupBy({ by, agg?, where? })`. */
export interface TableGroupByOptions<TDocument, O extends AggregateOp = AggregateOp> extends RestrictableQueryOptions<TDocument> {
    agg?: { field?: keyof TDocument & string; op: O };
    by: ReadonlyArray<keyof TDocument & string>;
}

/** Relation-aware twin of {@link TableGroupByOptions} (see {@link RestrictableQueryOptionsOf}). */
export interface TableGroupByOptionsOf<
    DM,
    REL extends Record<keyof DM, object>,
    T extends keyof DM,
    O extends AggregateOp = AggregateOp,
> extends RestrictableQueryOptionsOf<DM, REL, T> {
    agg?: { field?: keyof DM[T] & string; op: O };
    by: ReadonlyArray<keyof DM[T] & string>;
}

/** One entry returned by `groupBy` — the group's by-tuple plus the reducer value. */
export interface GroupByEntry<TDocument, O extends AggregateOp = AggregateOp> {
    key: Partial<TDocument>;
    value: AggregateValueOf<O>;
}

/** Args for `ctx.db.<table>.rank(name, args)`. `row` is either an id or a row doc. */
export interface TableRankOptions<TDocument> extends RestrictableQueryOptions<TDocument> {
    row: string | TDocument;
}

/** Result of `rank` — 1-based position within the partition + partition total. */
export interface RankResult {
    position: number;
    total: number;
}

/** Args for `ctx.db.<table>.rankPage(name, args)`. */
export interface TableRankPageOptions<TDocument> extends RestrictableQueryOptions<TDocument> {
    cursor?: null | string;
    take?: number;
}

/** One page returned by `rankPage`. */
export interface RankPage<TDocument> {
    continueCursor: null | string;
    isDone: boolean;
    page: TDocument[];
}

/**
 * Builder passed to `.withSearchIndex(name, q => …)`. `.search(field, query)`
 * runs the full-text match against the index's searchable field; `.eq(field,
 * value)` narrows by a declared filter field. Field names are constrained to
 * the table's columns.
 */
export interface SearchFilterBuilder<TDocument> {
    eq: <F extends keyof TDocument & string>(field: F, value: TDocument[F]) => SearchFilterBuilder<TDocument>;
    search: (field: keyof TDocument & string, query: string) => SearchFilterBuilder<TDocument>;
}

/**
 * Chainable reader returned by `.withSearchIndex()` — rows come back ordered
 * by relevance. `.paginate()` is intentionally absent (a relevance-ordered
 * search can't keyset-paginate); cap the result set with `.take(n)`.
 */
export interface SearchReader<TDocument> {
    collect: () => Promise<TDocument[]>;

    /**
     * Like `.collect()`, but pairs each matched document with the relevance
     * score the FTS engine already computed to produce the descending order —
     * `.collect()` throws it away after sorting by it, this surfaces it
     * instead. Ordered by `score` descending, same order as `.collect()`.
     */
    collectWithScores: () => Promise<{ document: TDocument; score: number }[]>;
    first: () => Promise<TDocument | null>;
    take: (limit: number) => Promise<TDocument[]>;
    unique: () => Promise<TDocument | null>;
}

/**
 * The {@link SearchReader} of a `.global()` table. Its backends order by the
 * relevance score in SQL but do not return it, so there is no
 * `.collectWithScores()`.
 */
export type GlobalSearchReader<TDocument> = Omit<SearchReader<TDocument>, "collectWithScores">;

/** A latitude/longitude point (WGS84 decimal degrees) accepted by geo queries. */
export interface GeoPointInput {
    lat: number;
    lng: number;
}

/** An axis-aligned latitude/longitude bounding box (`sw`/`ne` corners). */
export interface GeoBoundingBox {
    ne: GeoPointInput;
    sw: GeoPointInput;
}

/**
 * Builder passed to `.withGeoIndex(name, q => …)`. Call exactly one of
 * `.near(point, radiusMeters)` (proximity, nearest-first) or `.within(box)`
 * (bounding-box).
 */
export interface GeoFilterBuilder {
    near: (point: GeoPointInput, radiusMeters: number) => GeoFilterBuilder;
    within: (box: GeoBoundingBox) => GeoFilterBuilder;
}

/**
 * Chainable reader returned by `.withGeoIndex()`. `.near()` results come back
 * ordered nearest-first; `.within()` results by row creation time. `.paginate()`
 * is intentionally absent — cap the result set with `.take(n)`.
 */
export interface GeoReader<TDocument> {
    collect: () => Promise<TDocument[]>;

    /**
     * Like `.collect()`, but pairs each matched document with the distance
     * (in meters) from `.near()`'s point that the read already computed to
     * produce the nearest-first order. `.within()` box matches have no
     * point-distance metric, so `distanceMeters` is `null` for those rows
     * rather than a misleading `0`.
     */
    collectWithScores: () => Promise<{ distanceMeters: null | number; document: TDocument }[]>;
    first: () => Promise<TDocument | null>;
    take: (limit: number) => Promise<TDocument[]>;
    unique: () => Promise<TDocument | null>;
}

/** Read-only typed table accessor exposed on `QueryCtx.db.<table>`. */
export interface TableReaderFacade<
    DM,
    REL extends Record<keyof DM, object>,
    RANK extends Record<keyof DM, string>,
    SEARCH extends Record<keyof DM, string>,
    T extends keyof DM,
    GEO extends Record<keyof DM, string> = Record<keyof DM, never>,
    GLOBAL extends keyof DM = never,
> {
    /**
     * Reduce rows in this table to a scalar (`avg`/`max`/`min`/`sum` — `count`
     * lives on its own method). Routes through a declared `aggregateIndex` when
     * the planner can prove the request is answerable; otherwise scans.
     */
    aggregate: <O extends AggregateOp>(options: TableAggregateOptionsOf<DM, REL, T, O>) => Promise<AggregateValueOf<O>>;

    /**
     * Count rows. The planner routes `where` keys that match a declared
     * `aggregateIndex.by` set to the indexed counter (no scan); otherwise
     * falls back to a SCAN. Accepts either a bare `where` tree or the broader
     * RestrictableQueryOptions shape; the latter is the seam the RLS layer
     * uses to inject `baseWhere` and `restrictsCounts`.
     */
    count: (where?: RestrictableQueryOptionsOf<DM, REL, T> | WhereOf<DM, REL, T>) => Promise<number>;

    /** `true` when at least one row matches `where` (any row when omitted). RLS-filtered exactly like `findFirst`. */
    exists: (where?: WhereOf<DM, REL, T>) => Promise<boolean>;

    /**
     * Describe how this table would run `findMany(args)` without running it: the SQL, its bound
     * parameters, and the database's own plan, one line per step. Use it to check that a filter is
     * served by an index (`SEARCH … USING INDEX by_room`) rather than a scan (`SCAN …`).
     *
     * Honors RLS and soft delete exactly like the read, so the plan is the one your caller would get.
     * Explaining does not subscribe a live query to this table. A relation filter in `where` is resolved
     * first with an ordinary read of the related table, which does subscribe to that table, since the ids
     * it matched are part of `params`. Takes no `with` or `select`: neither changes the statement.
     *
     * `params` carries values your RLS policies injected and, for a relation filter, the ids it matched.
     * Keep the result on the server rather than returning it to a client.
     */
    explain: (args?: QueryArgsOf<DM, REL, T>) => Promise<QueryPlan>;
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the identity element of the with-arg intersections; `object` changes inference
    findFirst: <W extends WithArg<DM, REL, T> = {}, S extends ReadonlyArray<keyof DM[T] & string> | undefined = undefined>(
        args?: QueryArgsOf<DM, REL, T> & { select?: S; with?: W },
    ) => Promise<LoadWith<DM, REL, T, W, S> | null>;
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the identity element of the with-arg intersections; `object` changes inference
    findFirstOrThrow: <W extends WithArg<DM, REL, T> = {}, S extends ReadonlyArray<keyof DM[T] & string> | undefined = undefined>(
        args?: QueryArgsOf<DM, REL, T> & { select?: S; with?: W },
    ) => Promise<LoadWith<DM, REL, T, W, S>>;
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the identity element of the with-arg intersections; `object` changes inference
    findMany: <W extends WithArg<DM, REL, T> = {}, S extends ReadonlyArray<keyof DM[T] & string> | undefined = undefined>(
        args?: QueryArgsOf<DM, REL, T> & { select?: S; with?: W },
    ) => Promise<QueryPage<LoadWith<DM, REL, T, W, S>>>;

    /**
     * The one row matching `where`, or `null` when none does — and a `NOT_UNIQUE`
     * error when a SECOND one matches, so a broken uniqueness invariant surfaces at
     * the read rather than as a wrong answer downstream. `findFirst` drops that
     * assertion; this is the ORM spelling of the fluent reader's `.unique()`.
     *
     * `limit`/`cursor`/`endCursor` are not accepted rather than silently ignored: paging a read
     * that must match at most one row is the assertion being dropped again.
     */
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- `{}` is the identity element of the with-arg intersections; `object` changes inference
    findUnique: <W extends WithArg<DM, REL, T> = {}, S extends ReadonlyArray<keyof DM[T] & string> | undefined = undefined>(
        args?: Omit<QueryArgsOf<DM, REL, T>, "cursor" | "endCursor" | "limit"> & { select?: S; with?: W },
    ) => Promise<LoadWith<DM, REL, T, W, S> | null>;
    get: (id: Id<string & T>) => Promise<DM[T] | null>;

    /**
     * Group rows by the named keys and apply `agg` per group (defaults to
     * `count`). Answered from the counter table when an aggregate index's
     * `by` matches `options.by` exactly; otherwise scans.
     */
    groupBy: <O extends AggregateOp = "count">(options: TableGroupByOptionsOf<DM, REL, T, O>) => Promise<ReadonlyArray<GroupByEntry<DM[T], O>>>;

    /**
     * Return the 1-based position of `options.row` within its partition
     * under the declared rankIndex `indexName`, plus the partition's total
     * row count. `null` when the row isn't in the index. Honors the same
     * `baseWhere` / `restrictsCounts` RLS seam as `count()`.
     */
    rank: (indexName: RANK[T], options: TableRankOptions<DM[T]>) => Promise<null | RankResult>;

    /**
     * Walk the rank companion in declared sort order — sorted pagination
     * accelerator. `options.where` may pin the partition; `cursor`/`take`
     * follow the Convex-style keyset shape.
     */
    rankPage: (indexName: RANK[T], options?: TableRankPageOptions<DM[T]>) => Promise<RankPage<DM[T]>>;

    /**
     * Restrict the query to a declared `.geoIndex()` and run a proximity /
     * bounding-box match. `indexName` is constrained to this table's geo indexes
     * (`never` when it declares none). Returns a distance-ordered reader —
     * finish with `.take(n)` / `.collect()`.
     */
    withGeoIndex: (indexName: GEO[T], build: (q: GeoFilterBuilder) => GeoFilterBuilder) => GeoReader<DM[T]>;

    /**
     * Restrict the query to a declared `.searchIndex()` and run a full-text
     * match. `indexName` is constrained to this table's search indexes
     * (`never` when it declares none). Returns a relevance-ordered reader —
     * finish with `.take(n)` / `.collect()`. On a table in `GLOBAL` the reader
     * is a {@link GlobalSearchReader}; only `.collectWithScores()` depends on
     * that, so code generic over `T` keeps every other method.
     */
    withSearchIndex: (
        indexName: SEARCH[T],
        search: (q: SearchFilterBuilder<DM[T]>) => SearchFilterBuilder<DM[T]>,
    ) => [GLOBAL] extends [never]
        ? SearchReader<DM[T]>
        : GlobalSearchReader<DM[T]> & (T extends GLOBAL ? unknown : Pick<SearchReader<DM[T]>, "collectWithScores">);
}

/** Read-write typed table accessor exposed on `MutationCtx.db.<table>` / `ActionCtx.db.<table>`. */
export interface TableWriterFacade<
    DM,
    IM extends Record<keyof DM, object>,
    REL extends Record<keyof DM, object>,
    RANK extends Record<keyof DM, string>,
    SEARCH extends Record<keyof DM, string>,
    T extends keyof DM,
    GEO extends Record<keyof DM, string> = Record<keyof DM, never>,
    GLOBAL extends keyof DM = never,
> extends TableReaderFacade<DM, REL, RANK, SEARCH, T, GEO, GLOBAL> {
    /**
     * Delete a row by id. On a `.softDelete()` table this flips the marker column
     * (and cascades as a soft delete) instead of removing the row; use
     * {@link TableWriterFacade.hardDelete} to force physical removal.
     */
    delete: (id: Id<string & T>) => Promise<void>;

    /**
     * Delete many rows in this table. Pass an array of ids (requested count is
     * returned; unknown ids are no-ops) or `{ where }` to delete matching rows
     * (actual removed count is returned). Atomic within a mutation.
     */
    deleteMany: {
        (ids: ReadonlyArray<Id<string & T>>, options?: { limit?: number }): Promise<{ deleted: number }>;
        (args: { limit?: number; where: Partial<DM[T]> }): Promise<{ deleted: number }>;
    };

    /** Physically remove a row (and physically cascade `onDelete`), bypassing `.softDelete()`. Same as `delete()` on a non-soft table. */
    hardDelete: (id: Id<string & T>) => Promise<void>;

    /**
     * Insert a document, returning its minted id. With `{ skipDuplicates: true }`
     * a UNIQUE-constraint breach resolves to `null` (the row already exists)
     * instead of throwing — the return type widens to `Id | null` on that overload.
     */
    insert: {
        (values: InsertValues<DM, IM, REL, T>, options: { skipDuplicates: true }): Promise<Id<string & T> | null>;
        (values: InsertValues<DM, IM, REL, T>, options?: { skipDuplicates?: boolean }): Promise<Id<string & T>>;
    };

    /**
     * Insert many documents into this table in one call, returning the minted ids
     * in input order. With `{ skipDuplicates: true }`, UNIQUE breaches resolve to
     * `null` for that row instead of failing the batch. Atomic within a mutation.
     */
    insertMany: {
        (values: ReadonlyArray<IM[T]>, options: { limit?: number; skipDuplicates: true }): Promise<(Id<string & T> | null)[]>;
        (values: ReadonlyArray<IM[T]>, options?: { limit?: number; skipDuplicates?: boolean }): Promise<Id<string & T>[]>;
    };
    patch: (id: Id<string & T>, values: PatchValues<IM[T], DM[T]> & RelationWrites<DM, REL, T>) => Promise<void>;

    /**
     * Patch many rows in this table. Pass an array of `{ id, values }` or
     * `{ where, values }` to patch matching rows with the same values. Returns
     * the actual patched count. Atomic within a mutation.
     */
    patchMany: {
        (patches: ReadonlyArray<{ id: Id<string & T>; values: PatchValues<IM[T], DM[T]> }>, options?: { limit?: number }): Promise<{ patched: number }>;
        (args: { limit?: number; values: PatchValues<IM[T], DM[T]>; where: Partial<DM[T]> }): Promise<{ patched: number }>;
    };
    replace: (id: Id<string & T>, values: IM[T]) => Promise<void>;

    /** Un-soft-delete a row by id: clears the `.softDelete()` marker so list reads see it again. Throws on a non-soft table. */
    restore: (id: Id<string & T>) => Promise<void>;

    /**
     * Insert when no existing row matches `target`, otherwise patch the match with
     * `update` (defaulting to `create`). `target` names a `.unique()` column (or a
     * tuple) used to look it up. Returns the row id and whether it was `created`.
     * Composes `findFirst` + `insert`/`patch`, so RLS gates each step.
     *
     * On a `.softDelete()` table a deleted row keeps its unique values. When one holds the `target` key this throws
     * `CONFLICT` by default. With `onDeleted: "restore"` it brings that row back, patches it as it would a live match
     * and returns its id; columns `update` leaves out keep the values they had when the row was deleted. Use it only
     * with a unique `target`: any deleted row that matches is brought back, whether or not the insert would collide.
     */
    upsert: (args: {
        create: InsertValues<DM, IM, REL, T>;
        onDeleted?: UpsertOnDeleted;
        target: UpsertTargetOf<DM, T>;
        update?: PatchValues<IM[T], DM[T]> & RelationWrites<DM, REL, T>;
    }) => Promise<{ created: boolean; id: Id<string & T> }>;

    /** Sequential {@link TableWriterFacade.upsert} over many rows sharing one `target`; one result per input row, in order. */
    upsertMany: (args: {
        onDeleted?: UpsertOnDeleted;
        rows: ReadonlyArray<{ create: InsertValues<DM, IM, REL, T>; update?: PatchValues<IM[T], DM[T]> & RelationWrites<DM, REL, T> }>;
        target: UpsertTargetOf<DM, T>;
    }) => Promise<{ created: boolean; id: Id<string & T> }[]>;
}

/** What an `upsert` does when only a soft-deleted row matches: fail with `CONFLICT`, or bring the row back and patch it. */
export type UpsertOnDeleted = "error" | "restore";

/** Conflict target for `upsert`/`upsertMany`: one column of table `T`, or a tuple of them. */
export type UpsertTargetOf<DM, T extends keyof DM> = ReadonlyArray<keyof DM[T] & string> | (keyof DM[T] & string);

/**
 * The values a `patch` accepts: any column's own type, for a number or boolean
 * column also an atomic operator ({@link NumberFieldOperator}, {@link BooleanFieldOperator}),
 * and `null`, which removes the field, for a column that is optional in the `Stored` document.
 */
export type PatchValues<Row, Stored> = PathPatch<Row> & {
    [K in keyof Row]?: Row[K] | OperatorFor<NonNullable<Row[K]>> | UnsetFor<Stored, K>;
};

/** What `explain` returns: the SQL a read compiles to, its bound parameters, and the database's plan for it. */
export interface QueryPlan {
    /** The bound parameters, in order. */
    params: unknown[];
    /** One line per plan step, as the database reports it. */
    plan: string[];
    /** The statement the read compiles to. */
    sql: string;
}

/**
 * Nested write for a to-one relation: point the row at `Target` (`connect`), or clear the link (`disconnect`, which
 * needs a foreign key that can be empty). One or the other, not both.
 */
export type ToOneRelationWrite<TargetId> = { connect: TargetId; disconnect?: never } | { connect?: never; disconnect: true };

/**
 * Nested write for a to-many relation: point `Target` rows at this one (`connect`), release them (`disconnect`, which
 * needs a foreign key that can be empty), or replace the whole list (`set`: rows not named are released). `set`
 * cannot be combined with the other two.
 */
export type ToManyRelationWrite<TargetId> =
    | { connect?: never; disconnect?: never; set: ReadonlyArray<TargetId> }
    | { connect?: ReadonlyArray<TargetId>; disconnect?: ReadonlyArray<TargetId>; set?: never };

/**
 * Nested relation writes accepted by `insert`, `patch` and `upsert`, keyed by relation name:
 * `{ author: { connect: userId } }`, `{ posts: { set: [a, b] } }`. A table with no relations contributes none
 * (`unknown`, the identity for `&`, never `{}`: an empty object type would switch off the weak-type check).
 */
export type RelationWrites<DM, REL extends Record<keyof DM, object>, T extends keyof DM> = [keyof REL[T]] extends [never]
    ? unknown
    : {
          [K in keyof REL[T]]?: REL[T][K] extends { __relationKind: "one"; __target: infer Target extends keyof DM }
              ? ToOneRelationWrite<Id<string & Target>>
              : REL[T][K] extends { __relationKind: "many"; __target: infer Target extends keyof DM }
                ? ToManyRelationWrite<Id<string & Target>>
                : never;
      };

/**
 * What `insert` accepts: the row as it is, or the row without its to-one foreign keys plus the nested writes that
 * supply them. Leaving a key out with no `connect` to supply it is not caught by the type — the store's own
 * validation rejects the missing field.
 */
export type InsertValues<DM, IM extends Record<keyof DM, object>, REL extends Record<keyof DM, object>, T extends keyof DM> =
    | IM[T]
    | (Omit<IM[T], OneRelationFields<REL[T]>> & RelationWrites<DM, REL, T>);

/** Per-table read facade — `ctx.db.<table>` on a `QueryCtx`. */
export type DatabaseReaderFacade<
    DM,
    REL extends Record<keyof DM, object>,
    RANK extends Record<keyof DM, string>,
    SEARCH extends Record<keyof DM, string>,
    GEO extends Record<keyof DM, string> = Record<keyof DM, never>,
    GLOBAL extends keyof DM = never,
> = {
    readonly [T in keyof DM]: TableReaderFacade<DM, REL, RANK, SEARCH, T, GEO, GLOBAL>;
};

/** Per-table read-write facade — `ctx.db.<table>` on a `MutationCtx` / `ActionCtx`. */
export type DatabaseWriterFacade<
    DM,
    IM extends Record<keyof DM, object>,
    REL extends Record<keyof DM, object>,
    RANK extends Record<keyof DM, string>,
    SEARCH extends Record<keyof DM, string>,
    GEO extends Record<keyof DM, string> = Record<keyof DM, never>,
    GLOBAL extends keyof DM = never,
> = {
    readonly [T in keyof DM]: TableWriterFacade<DM, IM, REL, RANK, SEARCH, T, GEO, GLOBAL>;
};
