/**
 * `rls(policies)` — the procedure-builder middleware that activates
 * Row-Level Security for the downstream handler.
 *
 * What it does, at runtime:
 *
 * 1. **Reads** — wraps `ctx.db.findMany`/`findFirst`/`findFirstOrThrow`/
 * `query`/`count`/`get` plus the analytical reads
 * `aggregate`/`groupBy`/`rank`/`rankBefore`/`rankPage`. Per table with a `read`
 * policy, builds the effective `baseWhere` (intersection of role-applicable
 * predicates) and threads it through the underlying ORM via the public
 * `QueryArgs.baseWhere` seam (see `@lunora/do/src/query-args.ts`).
 * `aggregate`/`groupBy` are scoped to `where`, so the `baseWhere` is AND-merged
 * and the reduction only sees policy-visible rows. `count` and the rank family
 * (`rank`/`rankBefore`/`rankPage`) are counts-of-partition that can't be safely
 * narrowed, so they fail closed with `COUNT_RLS_UNSUPPORTED` (kitcn's
 * documented constraint) — but only when the request's policies actually
 * NARROW the table. A read policy that resolves to `true` here (an admin
 * branch, a permission grant, a plain allow-all) yields no `baseWhere`, the
 * count is exact, and it is served. Every method the wrapper doesn't override
 * (e.g. `normalizeId`, `system`) passes through untouched.
 *
 * 2. **Writes** — wraps `insert`/`patch`/`replace`/`delete`. For an
 * `update`/`delete` it fetches the pre-write row through the *unwrapped* writer
 * (RLS doesn't apply to the policy evaluator itself, only to the caller-visible
 * reader) and runs the matching write policy with `row` set; for `insert` it
 * runs the policy against the candidate document. A policy returning `false`
 * aborts the write with `LunoraError("FORBIDDEN")`.
 *
 * 3. **Opt-in scope** — a policy applies only inside procedures whose builder
 * chain includes this middleware. The `rls()` call site is the boundary;
 * procedures without it see the unwrapped `ctx.db` and ignore every policy in
 * the list. This is by design (PLAN2 §3.2).
 *
 * 4. **Composition** — several `rls()` steps in one chain COMPOSE. Reads
 * AND-merge (each step narrows further; within a step the table's policies
 * still OR) and a write must be allowed by every step that gates its table.
 * A later step can therefore only tighten what an earlier one permitted, never
 * widen it.
 *
 * What it deliberately does **not** touch:
 *
 * - The `{ kind, args, handler }` dispatch contract.
 * - Triggers — cross-row trigger logic by design has the full row already
 * (`event.before`/`event.after`), so RLS gates the user-facing DB methods
 * inside trigger handlers but never the trigger payload itself. The wrapper is
 * installed on `ctx.db`; trigger internals use the underlying writer.
 * - `count()` is intercepted only on tables with an active read policy —
 * unrelated tables count freely.
 *
 * The middleware is signature-compatible with the builder's `Middleware<>`,
 * so `.use(rls(policies))` slots in like any other middleware.
 */
import { isLunoraError, LunoraError } from "@lunora/errors";
// The traversal itself, not a structural mirror of it. Every other read here is
// table-named, so the wrapper can `route()` it; a traversal DISCOVERS its tables
// as it walks, so the only way to route one per hop is to run the walk here over
// a reader this wrapper controls. `@lunora/shard-engine` does not depend on
// `@lunora/server`, so the edge is acyclic.
//
// A VALUE import only. The types stay structurally mirrored below like every
// other `@lunora/*` shape this file reads: a `import type { … } from
// "@lunora/shard-engine"` here lands in `@lunora/server`'s published `.d.ts`,
// and every package that builds against `@lunora/server` without declaring
// `@lunora/shard-engine` then resolves it through pnpm's hoist — which packem
// fails the build over, by design.
import { assertNoMarkerWrite, findRelated, removeUnsetColumns, scopeVectors, whereFilter } from "@lunora/shard-engine";
import { isPlainObject } from "@lunora/wire";

// `isPlainObject` comes from the wire codec rather than being re-declared here;
// its prototype check is what keeps a `Date` or a `Map` from passing as an
// options bag. See `./where-match` for the full story.
import { assertWithinBatchCap, DEFAULT_BATCH_LIMIT, resolveBatchCap } from "../../../../shared/batch-cap";
import { previewPatch } from "../../../../shared/field-operators";
import { isRelationPredicate, UNFILTERED_RELATION_SCOPE } from "../../../../shared/relation-operators";
import type { PolicyMiddleware } from "../builder/types";
import type { QueryPlan } from "../data-model";
import type { FacadeEntry } from "../facade";
import { bindOrm, copyDatabaseEntries, isRowSoftDeleted } from "../facade";
import { optionalWriterOverride } from "../optional-writer-override";
import type { ShardRankPageResultLike } from "../rank-page-rows-shape";
import type { SchemaColumns } from "../schema";
import decide from "./decision";
import { tagRlsMiddleware } from "./policy-tag";
import { deny } from "./predicates";
import type { Permission, Policy, PolicyContext, RlsOptions, Role, WhereInput } from "./types";
import { containsRelationPredicate, keepsWhere, matchesWhere, negatesRelationPredicate, provesWhere, readersDisagree } from "./where-match";

/**
 * A post-image verdict handed to the store, which takes it on the row it reads. Structural mirror of
 * `@lunora/shard-engine`'s `PatchVerifier`/`PatchWriteOptions`, declared here because a `.d.ts` that names a
 * shard-engine type would have to hoist it (see the note at the top of this file on the other mirrors).
 */
type PatchVerifier = (previous: Record<string, unknown>, next: Record<string, unknown>) => boolean;

interface PatchWriteOptions {
    verify?: PatchVerifier;
}

/** One row whose written foreign keys are judged: `id` and `stored` are the row being updated, absent on an insert. */
interface ParentCheckEntry {
    document: Record<string, unknown>;
    id?: string;
    stored?: Record<string, unknown>;
}

/** Structural mirror of `@lunora/shard-engine`'s `DeleteVerifier`: a delete verdict the store takes on the row it reads. */
type DeleteVerifier = (row: Record<string, unknown>) => boolean;

/** Structural mirror of `@lunora/shard-engine`'s `CascadeVerifier`: a verdict on each row a cascade removes (`next` absent) or rewrites. */
type CascadeVerifier = (table: string, row: Record<string, unknown>, next?: Record<string, unknown>) => boolean;

/** Structural mirror of `@lunora/shard-engine`'s `InsertVerifier`: an insert verdict the store takes on the row it writes. */
type InsertVerifier = (row: Record<string, unknown>) => boolean;

/** Both verdicts on one row have to pass, as {@link bothVerify} requires of patch verdicts. */
const bothRowVerify = (caller: DeleteVerifier | undefined, policy: DeleteVerifier | undefined): DeleteVerifier | undefined =>
    caller === undefined || policy === undefined ? (caller ?? policy) : (row) => caller(row) && policy(row);

/** The verdicts of `ids` that carry one, as `deleteMany` options; none when no id does. */
const verdictsOf = (ids: ReadonlyArray<string>, verify: ReadonlyMap<string, DeleteVerifier>): { verify?: ReadonlyMap<string, DeleteVerifier> } => {
    const picked = new Map<string, DeleteVerifier>();

    for (const id of ids) {
        const verdict = verify.get(id);

        if (verdict !== undefined) {
            picked.set(id, verdict);
        }
    }

    return picked.size > 0 ? { verify: picked } : {};
};

/** Delete one writer's group of decided ids, each policy row with its verdict for the store to take again. */
const deleteGroup = async (
    writer: RlsDatabase,
    table: string,
    group: ReadonlyArray<string>,
    verify: ReadonlyMap<string, DeleteVerifier>,
    verifyCascade: CascadeVerifier,
): Promise<void> => {
    // The type requires a batch delete, but a structural writer handed in at runtime may omit it.
    if (typeof writer.deleteMany === "function") {
        await writer.deleteMany(table, group, { limit: Number.POSITIVE_INFINITY, ...verdictsOf(group, verify), verifyCascade });

        return;
    }

    for (const id of group) {
        // eslint-disable-next-line no-await-in-loop -- sequential, mirrors looped single deletes
        await writer.delete(table, id, { verify: verify.get(id), verifyCascade });
    }
};

/** A caller's own post-image check and the policy's both have to pass; either alone must not replace the other. */
const bothVerify = (caller: PatchVerifier | undefined, policy: PatchVerifier | undefined): PatchVerifier | undefined =>
    caller === undefined || policy === undefined ? (caller ?? policy) : (previous, next) => caller(previous, next) && policy(previous, next);

/**
 * Structural mirror of `@lunora/do`'s `QueryArgs` and `CountArgs`. The
 * runtime ORM in `@lunora/do`/`@lunora/d1` reads `baseWhere` /
 * `restrictsCounts` straight off these option objects, so as long as the
 * fields here stay name-compatible the wrapper is portable across the two
 * dialects without an inter-package dependency.
 */
interface QueryArgs {
    baseWhere?: WhereInput;
    /** Read the authoritative copy, not a replica; the RLS wrapper forwards it unchanged (see `@lunora/do`'s `QueryArgs`). */
    consistency?: "primary";
    cursor?: null | string;

    /**
     * Opt a list read back into a `.softDelete()` table's tombstoned rows. Set by
     * the chunked erase's re-location for a `{ hard: true }` delete, which must find
     * a row an earlier delete of the page soft-deleted and physically remove it; the
     * read `baseWhere` still applies (see `@lunora/do`'s `QueryArgs`).
     */
    includeDeleted?: boolean;
    limit?: number;
    orderBy?: ReadonlyArray<unknown>;

    /**
     * Per-target-table read filter the RLS wrapper attaches so a `with` relation
     * is policy-filtered on its own hop (see `@lunora/do`'s `QueryArgs`). Mirrors
     * the top-level read: `(table) => readBase(table).baseWhere`.
     */
    relationBaseWhere?: (table: string) => undefined | WhereInput;
    restrictsCounts?: boolean;
    where?: WhereInput;
    with?: Record<string, unknown>;
}

interface CountArgs {
    baseWhere?: WhereInput;
    relationBaseWhere?: (table: string) => undefined | WhereInput;
    restrictsCounts?: boolean;
    where?: WhereInput;
}

/** Structural mirror of `@lunora/do`'s `AggregateOptions` — only the fields the wrapper touches. */
interface AggregateArgs {
    baseWhere?: WhereInput;
    field?: string;
    op: string;
    relationBaseWhere?: (table: string) => undefined | WhereInput;
    restrictsCounts?: boolean;
    where?: WhereInput;
}

/** Structural mirror of `@lunora/do`'s `GroupByOptions`. */
interface GroupByArgs {
    agg?: { field?: string; op: string };
    baseWhere?: WhereInput;
    by: ReadonlyArray<string>;
    relationBaseWhere?: (table: string) => undefined | WhereInput;
    restrictsCounts?: boolean;
    where?: WhereInput;
}

/** Structural mirror of `@lunora/do`'s `RankOptions`. */
interface RankArgs {
    baseWhere?: WhereInput;
    restrictsCounts?: boolean;
    row: Record<string, unknown> | string;
    where?: WhereInput;
}

/** Structural mirror of `@lunora/do`'s `RankBeforeOptions`. */
interface RankBeforeArgs {
    partitionKey: string;
    restrictsCounts?: boolean;
    rowId: string;
    sortValues: ReadonlyArray<unknown>;
}

/** Structural mirror of `@lunora/do`'s `RankPageOptions`. */
interface RankPageArgs {
    baseWhere?: WhereInput;
    cursor?: null | string;
    restrictsCounts?: boolean;
    take?: number;
    where?: WhereInput;
}

/**
 * Structural mirror of `@lunora/shard-engine`'s `RelatedStart`.
 *
 * The document arm requires `_id` for the same reason the mirrored type does:
 * against a bare `Record<string, unknown>` the union collapses, because
 * `{ table, id }` is assignable to it.
 */
type RelatedStartLike = (Record<string, unknown> & { _id: string }) | { id: string; table: string };

/** Structural mirror of `@lunora/shard-engine`'s `RelationEdge` — one directed foreign-key edge. */
interface RelationEdgeLike {
    readonly array: boolean;
    readonly column: string;
    readonly name: string;
    readonly sourceTable: string;
    readonly targetTable: string;
}

/** Structural mirror of `@lunora/shard-engine`'s `RelatedOptions` — only the fields the wrapper forwards or fills. */
interface RelatedArgs {
    cursor?: null | string;
    depth?: number;
    direction?: "both" | "in" | "out";
    edges?: ReadonlyArray<string>;
    limit?: number;
    relationBaseWhere?: (table: string) => undefined | WhereInput;

    /**
     * Per-hop column mask. Declared because an OUTER `mask()` step hands it to
     * this wrapper's `related` (see `../mask/middleware`), and this wrapper now
     * runs the walk itself — so it has to forward the hook rather than let a
     * spread carry it to a delegate.
     */
    relationMask?: (table: string, rows: Record<string, unknown>[]) => Record<string, unknown>[];
}

/** Structural mirror of `@lunora/shard-engine`'s `RelatedPage`. */
interface RelatedPageLike {
    continueCursor: null | string;
    isDone: boolean;
    nodes: {
        depth: number;
        document: Record<string, unknown>;
        path: ReadonlyArray<string>;
        pathIds: ReadonlyArray<string>;
        score: number;
        table: string;
    }[];
}

interface QueryPage {
    continueCursor: null | string;
    isDone: boolean;
    page: Record<string, unknown>[];
}

interface TableReaderLike {
    collect: () => Promise<Record<string, unknown>[]>;
    filter: (predicate: (document: Record<string, unknown>) => boolean) => TableReaderLike;
    first: () => Promise<Record<string, unknown> | null>;
    paginate: (options: { cursor?: null | string; numItems: number }) => Promise<QueryPage>;
    take: (limit: number) => Promise<Record<string, unknown>[]>;
    withGeoIndex: (indexName: string, build: (q: unknown) => unknown) => TableReaderLike;
    withIndex: (indexName: string, range?: (q: unknown) => unknown) => TableReaderLike;
    withSearchIndex: (indexName: string, search: (q: unknown) => unknown) => TableReaderLike;
}

/**
 * Structural projection of the runtime ORM writer. The wrapper relies only
 * on these fields, so it's interchangeable between `@lunora/do`'s
 * `DatabaseWriterLike` and `@lunora/d1`'s `DatabaseWriterLike`.
 */
interface DatabaseWriterLike {
    /**
     * Reduce matching rows to a scalar. The RLS wrapper AND-merges the read
     * `baseWhere` into `options` so the reduction only sees policy-visible rows
     * (safe: an aggregate scoped to `where` never reveals a hidden row — see
     * `@lunora/do`'s `RestrictableQueryOptions`). Required: the only writer ever
     * wrapped is `@lunora/do`'s `createShardCtxDb`, which always implements it.
     */
    aggregate: (tableName: string, options: AggregateArgs) => Promise<null | number | string>;
    /** Update-policy check on row `id` with no write; see `@lunora/shard-engine`'s `DatabaseWriterLike.assertPatchAllowed`. */
    assertPatchAllowed?: (table: string, id: string) => Promise<void>;

    /**
     * The scalar foreign keys each table's writes verify against a parent row of this database. Published by the
     * writer (see `@lunora/shard-engine`'s `DatabaseWriterLike`); the wrapper refuses a parent the caller cannot
     * read exactly where the writer refuses an absent one.
     */
    checkedForeignKeys?: ReadonlyMap<string, ReadonlyArray<RelationEdgeLike>>;

    count: (tableName: string, whereOrArgs?: CountArgs | WhereInput) => Promise<number>;
    delete: (table: string, id: string, options?: { hard?: boolean; verify?: DeleteVerifier; verifyCascade?: CascadeVerifier }) => Promise<void>;
    /** Uncapped, chunked erase of a whole table. The RLS wrapper gates each row like a single delete. */
    deleteAll?: (tableName: string, options?: { chunkSize?: number; hard?: boolean }) => Promise<{ deleted: number }>;

    /** `verify` maps an id to the delete verdict the store takes on the row it reads, as `delete`'s is. */
    deleteMany: (
        table: string,
        ids: ReadonlyArray<string>,
        options?: { limit?: number; verify?: ReadonlyMap<string, DeleteVerifier>; verifyCascade?: CascadeVerifier },
    ) => Promise<{ deleted: number }>;

    /**
     * Tables a chunked delete cannot trust a page-wide row image for: `.global()` tables and tables whose delete can
     * reach a delete trigger or the table itself through relation delete actions. Published by the writer (see
     * `@lunora/shard-engine`'s `DatabaseWriterLike`).
     */
    deleteRereadTables?: ReadonlySet<string>;

    deleteWhere?: (tableName: string, where: WhereInput, options?: { limit?: number }) => Promise<{ deleted: number }>;

    explain: (tableName: string, args?: QueryArgs) => Promise<QueryPlan>;
    findFirst: (tableName: string, args?: QueryArgs) => Promise<Record<string, unknown> | null>;
    findFirstOrThrow: (tableName: string, args?: QueryArgs) => Promise<Record<string, unknown>>;
    findMany: (tableName: string, args?: QueryArgs) => Promise<QueryPage>;

    get: (table: string, id: string) => Promise<Record<string, unknown> | null>;

    /**
     * Group + reduce. Same `baseWhere` injection as `aggregate`: the per-group
     * reduction is scoped to policy-visible rows, so a group count tallies only
     * rows the caller may read. Required for the same reason as `aggregate`.
     */
    groupBy: (tableName: string, options: GroupByArgs) => Promise<ReadonlyArray<{ key: Record<string, unknown>; value: null | number | string }>>;

    insert: (
        tableName: string,
        document: Record<string, unknown>,
        options?: { allowExplicitId?: boolean; clientId?: string; verify?: InsertVerifier },
    ) => Promise<string>;
    insertMany: (
        tableName: string,
        documents: ReadonlyArray<Record<string, unknown>>,
        options?: { limit?: number; skipDuplicates?: boolean; verify?: InsertVerifier },
    ) => Promise<(string | null)[]>;

    insertManyUnsafe: (
        tableName: string,
        documents: ReadonlyArray<Record<string, unknown>>,
        options?: { allowExplicitId?: boolean; limit?: number; verify?: InsertVerifier },
    ) => Promise<string[]>;

    /**
     * Does the store currently hold an atomic write boundary open? Published by the writer (see
     * `@lunora/shard-engine`'s `DatabaseWriterLike`). A chunked erase trusts the page image only while a
     * mutation's serialized transaction is open; an action runs outside one, so every row is re-located.
     * Absent ⇒ treated as "not in a transaction" (the conservative default).
     */
    inTransaction?: () => boolean;

    /**
     * Optional table-aware lookup. The underlying writer (e.g. `@lunora/do`)
     * already knows the owning table of an id internally, so it can return
     * `{ row, tableName }` in a single round-trip. When present, the RLS wrapper
     * uses it to collapse the per-call membership-probe fan-out (1 `get` + N
     * `findFirst` across every policy table) down to one lookup. Writers that
     * don't implement it fall back to the probe path.
     */
    lookupById?: (id: string, expectedTable?: string) => Promise<null | { row: Record<string, unknown>; tableName: string }>;

    patch: (table: string, id: string, patch: Record<string, unknown>, options?: PatchWriteOptions) => Promise<void>;

    /** Conditional patch. Optional: a writer without an atomic conditional write omits it, and the wrapper refuses. */
    patchIf?: (
        tableName: string,
        id: string,
        args: { maxAttempts?: number; patch: Record<string, unknown>; verify?: PatchVerifier; where: WhereInput },
    ) => Promise<{ applied: boolean; attempts: number; doc: Record<string, unknown> | null }>;
    /** An entry's `options.verify` is taken by the store on the row it reads, as `patch`'s is. */
    patchMany: (
        table: string,
        patches: ReadonlyArray<{ id: string; options?: PatchWriteOptions; patch: Record<string, unknown> }>,
        options?: { limit?: number },
    ) => Promise<{ patched: number }>;
    patchWhere?: (tableName: string, args: { patch: Record<string, unknown>; where: WhereInput }, options?: { limit?: number }) => Promise<{ patched: number }>;
    query: (tableName: string) => TableReaderLike;

    /**
     * Rank a row within its partition. A position is a count-of-rows-before, so
     * — exactly like `count()` — it can't be trusted in an RLS-restricted
     * reader: the wrapper fails it closed with `COUNT_RLS_UNSUPPORTED`. Required
     * for the same reason as `aggregate`.
     */
    rank: (tableName: string, indexName: string, options: RankArgs) => Promise<null | { position: number; total: number }>;

    /** Cross-shard rank primitive — same count-of-before RLS hazard as `rank`; failed closed under a read policy. */
    rankBefore?: (tableName: string, indexName: string, options: RankBeforeArgs) => Promise<{ before: number; total: number }>;

    /**
     * Sorted pagination over a rank companion. The companion stores only the
     * partition + sort keys + id, so an arbitrary read `baseWhere` can't be
     * enforced against it (and re-filtering the fetched rows would break page
     * sizing). RLS therefore fails it closed rather than leak hidden rows.
     * Required for the same reason as `aggregate`.
     */
    rankPage: (tableName: string, indexName: string, options?: RankPageArgs) => Promise<QueryPage>;

    /**
     * Cross-shard companion to `rankPage`: same ranked slice, but each row
     * keeps its rank-key tuple for the query coordinator's k-way merge. Same
     * count-of-partition RLS hazard as `rankPage` — failed closed under a read
     * policy for the identical reason (see `rankPage` above).
     */
    rankPageRows?: (tableName: string, indexName: string, options?: RankPageArgs) => Promise<ShardRankPageResultLike>;

    /**
     * Relation-graph traversal. Declared so the copied `base` entries' shape is
     * typed, but never CALLED by the wrapper: the walk it performs is bound to
     * whatever writer this closure came from, and the wrapper has to route each
     * hop itself. It re-binds the traversal over {@link DatabaseWriterLike.relationEdges}
     * instead — see the `related` entry on the wrapper.
     */
    related?: (start: RelatedStartLike, options?: RelatedArgs) => Promise<RelatedPageLike>;

    /**
     * The schema's foreign-key edge set — what `related` walks. Published by the
     * writer (see `@lunora/shard-engine`'s `DatabaseWriterLike`) precisely so a
     * wrapper that must route the traversal per hop can run the walk itself
     * instead of delegating into a closure already bound to one writer.
     *
     * Present exactly when `related` is, so it is what this wrapper keys the
     * traversal off.
     */
    relationEdges?: ReadonlyArray<RelationEdgeLike>;

    replace: (table: string, id: string, document: Record<string, unknown>, options?: PatchWriteOptions & { allowExplicitId?: boolean }) => Promise<void>;
    restore?: (table: string, id: string, options?: PatchWriteOptions) => Promise<void>;

    /**
     * Soft-delete marker column per table, for tables declared `.softDelete()`. Published by the writer
     * (see `@lunora/shard-engine`'s `DatabaseWriterLike`). A re-located row whose marker is already set is
     * gone — the writer's delete is a no-op for it — so the chunked erase skips it instead of deleting and
     * counting it.
     */
    softDeleteFields?: ReadonlyMap<string, string>;

    /**
     * The columns of each table that a patch of `null` removes. Published by the writer (see `@lunora/shard-engine`'s
     * `DatabaseWriterLike`), so the update gate judges the row the store writes.
     */
    unsetOnNullFields?: ReadonlyMap<string, ReadonlySet<string>>;

    /**
     * Whole-shard erase. The RLS wrapper deliberately **fails this closed** rather
     * than wrapping it — see the wrapper's `wipeShard`.
     */
    wipeShard?: (options?: { chunkSize?: number; exclude?: ReadonlyArray<string>; tables?: ReadonlyArray<string> }) => Promise<{
        deleted: number;
        tables: Record<string, number>;
    }>;
}

/**
 * What a procedure's `ctx.db` must structurally satisfy for the middleware
 * to wrap it. We deliberately mirror `@lunora/do`'s `DatabaseWriterLike`
 * rather than `@lunora/server`'s nominal `DatabaseWriter`/`DatabaseReader`:
 * the runtime adapter that flows in is the `DatabaseWriterLike`-shaped one,
 * and structural matching keeps this module free of an `@lunora/do`-typed
 * `ctx`.
 */
type RlsDatabase = DatabaseWriterLike;

/** A row read for the write gate, with the policy table that owns it (`undefined` when no policy applies). */
interface LocatedRow {
    row: null | Record<string, unknown>;
    tableName: string | undefined;
}

/**
 * `BATCH_LIMIT_EXCEEDED`, the code the writer's own cap throws: a client that
 * catches it to chunk and retry must see the same code under `.rls()`.
 */
const batchLimitError = (message: string): LunoraError => new LunoraError("BATCH_LIMIT_EXCEEDED", message, { status: 400 });

/**
 * The writer's batch-write cap, checked here before any row is located. The
 * middleware's `deleteMany` / `patchMany` locate + policy-check every id first and
 * only then hand each writer its group (some ids route through `raw`, others
 * through `base`, and a patch carrying a per-row store verdict is written alone),
 * so the cap must hold for the whole call, not per group; the groups go to the
 * writer with an `Infinity` limit so it does not re-reject them.
 */
const assertBatchLimit = (count: number, limit: number | undefined, op: string): void => {
    assertWithinBatchCap(count, resolveBatchCap(limit, op, batchLimitError), op, batchLimitError);
};

/**
 * The slice of `ctx.auth` the policy middlewares read.
 *
 * `roles` has TWO sources and the effective list is their union, because the two
 * answer different questions and neither subsumes the other.
 *
 * The `roles` CLAIM on the resolved identity ({@link readIdentityRoles}) is what
 * the identity provider asserted about the caller. `ctx.auth.roles`, set by an
 * upstream middleware, is what a request-time mapping derived.
 *
 * Reading only the claim silently drops the second, which does not fail loudly —
 * a role-gated ALLOW branch stops firing and users lose access, and a role-gated
 * DENY branch stops firing and rows LEAK. A middleware declares its own context
 * type, so there is no compile-time signal either way.
 *
 * The middleware source reaches THIS path only. A live shape runs no procedure,
 * so `composeShapeReadWhere` sees the claim and nothing else — which is why the
 * shipped Access mapping mints its roles onto the identity
 * (`createAccessResolver({ roles })`) instead of into `ctx.auth.roles`. Anything
 * deriving roles in middleware must accept that shapes will not see them; see
 * the KNOWN DIVERGENCE note in `./shape-read-base`.
 *
 * What is deliberately absent is the same field on the TEST harness: see
 * `AccessIdentity` in `./explain`. A middleware setting `ctx.auth.roles` is a real
 * request-path producer; a test setting it directly is a world with no producer
 * at all, which is how role-gated policies passed their tests while evaluating
 * against an empty list in production.
 */
type AuthLike = {
    getIdentity?: () => Promise<Record<string, unknown> | null>;
    /** Role labels contributed by an upstream middleware, unioned with the identity's `roles` claim. */
    roles?: ReadonlyArray<string>;
    userId?: null | string;
};

/** Minimal shape the middleware needs on the incoming ctx. */
interface RlsContextIn {
    auth?: AuthLike;
    db: RlsDatabase;
}

/** Sentinel `WhereInput` that compiles to a vacuously-false predicate. See `./predicates`. */
const FALSE_PREDICATE: WhereInput = deny();

/**
 * Well-known key the secure-by-default guard (`@lunora/do`'s `guardWriter`)
 * hangs the UNWRAPPED writer off of. Under a `.rls("required")` schema the
 * generated `ctx.db` is GUARDED — every read/write against a non-`.public()`
 * table throws unless RLS was engaged. This middleware recovers the raw writer
 * through the same `Symbol.for` registry key (no `server → do` import) so it can
 * read/write the policy tables it authorizes without tripping the guard.
 * Non-guarded writers (non-`required` schemas) don't carry it, so the lookup
 * falls back to the writer itself and behavior is unchanged.
 */
const RLS_UNWRAP_SYMBOL = Symbol.for("lunora.ctxdb.rls-unwrap");

/**
 * The guard's relation gate, read off the guarded writer through the same kind of
 * `Symbol.for` key and absent on a writer that is not guarded: `gate` throws
 * `RlsRequiredError` for a protected table, and `trust` registers this
 * middleware's relation filter as the one the guard lets replace its own gate.
 */
const RLS_RELATION_GATE_SYMBOL = Symbol.for("lunora.ctxdb.rls-relation-gate");

/**
 * Key a wrapped writer carries its own accumulated policy chain under, so a
 * SECOND `.use(rls(...))` step composes with the first instead of replacing it.
 *
 * Without it the second step recovered the raw writer and wrapped THAT, routing
 * around step one entirely — a `rls([tenantScope])` followed by any other
 * `rls(...)` served the whole table. Multiple steps are a supported shape
 * (`protectPublic({ use })`, `composePluginMiddleware`, plain chained `.use`),
 * so the chain has to be visible to the next step. Non-enumerable for the same
 * reason {@link RLS_UNWRAP_SYMBOL} is: the wrapper is republished by copying its
 * enumerable entries.
 *
 * A `mask()` step BETWEEN two `rls()` steps ends the chain, on purpose. `mask()`
 * republishes `ctx.db` through `copyDatabaseEntries`, which does not carry a
 * non-enumerable key, so the second `rls()` wraps the MASK wrapper instead of
 * resuming. That nesting is the correct one: resuming from the pre-mask writers would route policy tables
 * around the mask and hand back the columns it redacts. A relation child still
 * gets every step's read policy: the later step's relation filter rides the
 * read through the mask, and the earlier step composes it with its own (see
 * `relationFilterFor`), so the mask stays on the child's rows. A DIRECT read of
 * a table only the later step gates is still reached through the earlier
 * wrapper, which does not know it and defers to the guard — so under
 * `.rls("required")` it denies. Fail-closed, and the remedy is to declare that
 * table in the earlier bundle too.
 */
const RLS_CHAIN_SYMBOL = Symbol.for("lunora.rls.wrapped-chain");

/**
 * Every relation read filter an `rls()` step minted, with the per-table read base it answers
 * from. Module-private, so a filter a caller passes in a read's args can never be mistaken for one.
 */
const relationReadBases = new WeakMap<object, (table: string) => { baseWhere: undefined | WhereInput; restricts: boolean }>();

/**
 * One `.use(rls(...))` step: the policies it declared, indexed by table, plus
 * the request context they evaluate under. Contexts are erased to `unknown`
 * because a chain's steps are independently typed — the same erasure the policy
 * tag already applies (see {@link tagRlsMiddleware}).
 */
interface RlsStep {
    readonly context: PolicyContext;
    readonly perTable: ReadonlyMap<string, ReadonlyArray<Policy>>;
}

/** The chain a wrapped writer republishes so the next `rls()` step can extend it. */
interface RlsChain {
    /** The writer the FIRST step was handed — the guarded one under `.rls("required")`. */
    readonly base: RlsDatabase;
    /** The unwrapped writer every step's authorized reads/writes route through. */
    readonly raw: RlsDatabase;
    readonly steps: ReadonlyArray<RlsStep>;
}

/** Read the accumulated chain off a writer a previous `rls()` step wrapped; `undefined` for a bare writer. */
const readChain = (database: RlsDatabase): RlsChain | undefined =>
    (database as unknown as Record<PropertyKey, unknown>)[RLS_CHAIN_SYMBOL] as RlsChain | undefined;

/**
 * Collect a per-table map from a flat policy list. Order within each table
 * is preserved so the merge below honors author-declared precedence.
 */
const indexByTable = <Context>(policies: ReadonlyArray<Policy<Context>>): Map<string, Policy<Context>[]> => {
    const map = new Map<string, Policy<Context>[]>();

    for (const policy of policies) {
        const existing = map.get(policy.table) ?? [];

        existing.push(policy);
        map.set(policy.table, existing);
    }

    return map;
};

/** Forbids before grants, each group in list order: what a request evaluates, and the order an explanation reports. */
const forbidsFirst = <T>(entries: ReadonlyArray<T>, policyOf: (entry: T) => { readonly effect?: "forbid" }): T[] => [
    ...entries.filter((entry) => policyOf(entry).effect === "forbid"),
    ...entries.filter((entry) => policyOf(entry).effect !== "forbid"),
];

/**
 * OR the allowing read policies' grants:
 *
 * - any `true` → unrestricted (return `undefined`).
 * - any `WhereInput` → OR them (multiple policies broaden access).
 * - all `false`/empty → deny (return the FALSE sentinel).
 * - all `undefined` → deny (the table is read-guarded but every policy
 * abstained — fail CLOSED, never reveal every row).
 *
 * The Convex / kitcn convention is "any matching policy reveals the row";
 * we mirror that by OR-ing the predicates. So a read policy returning `false`
 * grants nothing but refuses nothing either; refusing is `forbid(...)`'s job.
 */
const grantedReadWhere = <Context>(policies: ReadonlyArray<Policy<Context>>, context: PolicyContext<Context>): undefined | WhereInput => {
    const predicates: WhereInput[] = [];
    let sawTrue = false;

    for (const policy of policies) {
        if (policy.on !== "read" || policy.effect === "forbid") {
            continue;
        }

        const decision = decide(policy, context);

        if (decision === undefined) {
            continue;
        }

        if (decision === true) {
            sawTrue = true;
            break;
        }

        if (decision === false) {
            continue;
        }

        predicates.push(decision);
    }

    if (sawTrue) {
        return undefined;
    }

    // No granting decision (every policy abstained or denied): fail closed.
    if (predicates.length === 0) {
        return FALSE_PREDICATE;
    }

    return predicates.length === 1 ? predicates[0] : { OR: predicates };
};

/**
 * Refuse a forbid predicate the SQL read and the in-memory check would read differently: a field
 * compared with `{}` (a value to SQL, an empty bag of operators here) or with a class instance
 * holding operator keys (operators to SQL, a value here), or an `AND` that is not a list (dropped
 * by SQL, matching nothing here). Under `NOT` either one hides a row from one reader
 * and serves it from the other, so it is refused rather than read two ways.
 */
const assertForbidPredicate = (decision: WhereInput): void => {
    if (readersDisagree(decision)) {
        throw new LunoraError(
            "BAD_REQUEST",
            "forbid predicate compares a field with {} or a class instance holding operator keys, or holds an AND that is not a list; write the comparison with an operator on a plain object, e.g. { eq: value }",
        );
    }
};

/**
 * A copy of a forbid's decision with every relation predicate node marked unfiltered, so the engine resolves
 * `some` / `is` / `every` / `none` (under `NOT` too) over every child row rather than only the rows the caller can
 * read. A grant widens what a caller sees, so it may only lean on rows the caller can read; a forbid narrows, and
 * one that missed a flagged child because someone else wrote it would hide nothing. The decision is copied, never
 * marked in place: a policy may return one shared object that a grant reads too.
 */
const markForbidRelations = (decision: WhereInput): WhereInput => {
    const copy: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(decision)) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with markForbidValue, which walks nested decisions
        copy[key] = markForbidValue(key, value);
    }

    return copy;
};

/** One entry of a forbid decision: a boolean group, a relation node (marked), or a column predicate (kept). */
const markForbidValue = (key: string, value: unknown): unknown => {
    if ((key === "AND" || key === "OR") && Array.isArray(value)) {
        return value.map((branch: WhereInput) => markForbidRelations(branch));
    }

    if (key === "NOT" && isPlainObject(value)) {
        return markForbidRelations(value);
    }

    if (!isRelationPredicate(value)) {
        return value;
    }

    const node: Record<PropertyKey, unknown> = {};

    for (const [operator, nested] of Object.entries(value)) {
        node[operator] = isPlainObject(nested) ? markForbidRelations(nested) : nested;
    }

    node[UNFILTERED_RELATION_SCOPE] = true;

    return node;
};

/**
 * Decide the effective read `baseWhere` for a table: the OR of the allowing read
 * policies' grants ({@link grantedReadWhere}), minus every row a `forbid` read
 * policy refuses. A forbid returning `true` denies the read outright; one
 * returning a predicate adds `NOT predicate`, so the refused rows drop out of
 * the filter and the rest stay visible.
 *
 * Every forbid runs before any grant is looked at, so a refusal holds wherever it
 * sits in the list. This function is only ever reached when the table has at least
 * one read policy (see `readBase`), so a table whose read policies are all forbids
 * grants nothing and fails closed.
 */
const computeReadBaseWhere = <Context>(policies: ReadonlyArray<Policy<Context>>, context: PolicyContext<Context>): undefined | WhereInput => {
    const forbidden: WhereInput[] = [];

    for (const policy of policies) {
        if (policy.on !== "read" || policy.effect !== "forbid") {
            continue;
        }

        const decision = decide(policy, context);

        if (decision === true) {
            return FALSE_PREDICATE;
        }

        if (decision !== false && decision !== undefined) {
            forbidden.push(decision);
        }
    }

    // Checked once no forbid refused outright: a request that returns nothing never reads the rest.
    for (const decision of forbidden) {
        assertForbidPredicate(decision);
    }

    const exclusions = forbidden.map((decision): WhereInput => {
        return { NOT: markForbidRelations(decision) };
    });

    const granted = grantedReadWhere(policies, context);

    if (exclusions.length === 0 || granted === FALSE_PREDICATE) {
        return granted;
    }

    if (granted === undefined) {
        return exclusions.length === 1 ? exclusions[0] : { AND: exclusions };
    }

    return { AND: [granted, ...exclusions] };
};

/**
 * WITH-CHECK pass for a single policy whose USING (pre-image) decision passed
 * with `true`, or abstained (`undefined`), where a refused post-image still
 * vetoes the update: re-run `policy.when` with the post-image row substituted for
 * `context.row` and report whether the resulting row still qualifies. This
 * lifts the post-image guard the `WhereInput` branch already performs to the
 * boolean / relation-decision cases, where the pre-image verdict says nothing
 * about a column the patch reassigns.
 *
 * - `undefined` / `true` → the post-image qualifies (policy opts out / allows).
 * - `false` → the post-image is rejected.
 * - relation predicate → unsupported in write policies (loud, mirrors USING).
 * - `WhereInput` → the post-image must match the predicate.
 */
const satisfiesPostImage = <Context>(policy: Policy<Context>, context: PolicyContext<Context>, nextRow: Record<string, unknown>): boolean => {
    const postDecision = decide(policy, { ...context, row: nextRow });

    if (postDecision === undefined || postDecision === true) {
        return true;
    }

    if (postDecision === false) {
        return false;
    }

    if (containsRelationPredicate(postDecision)) {
        throw new LunoraError(
            "RELATION_PREDICATE_UNSUPPORTED",
            "relation predicates are not supported in write policies; use a read policy or a flat column check",
        );
    }

    return matchesWhere(nextRow, postDecision);
};

/**
 * Whether a forbid's decision refuses `row`. A predicate refuses every row not
 * provably outside it — the row must match `NOT predicate`, which is the filter a
 * read applies — so a NULL that leaves the comparison unknown refuses here exactly
 * as it hides the row from a read.
 */
const forbidRefuses = (decision: ReturnType<Policy["when"]>, row: Record<string, unknown> | undefined): boolean => {
    if (decision === true) {
        return true;
    }

    if (decision === false || decision === undefined) {
        return false;
    }

    if (containsRelationPredicate(decision)) {
        throw new LunoraError(
            "RELATION_PREDICATE_UNSUPPORTED",
            "relation predicates are not supported in write policies; use a read policy or a flat column check",
        );
    }

    assertForbidPredicate(decision);

    // Read as the SQL read does (case-folded `contains`, a boolean against 0/1 undecided), so a row a
    // read hides is refused here too rather than slipping through a stricter comparison.
    return row === undefined || !provesWhere(row, { NOT: decision });
};

/**
 * Evaluate a single write policy's USING (pre-image) decision plus, when a
 * post-image is supplied, its WITH-CHECK. Returns `true` to allow this policy,
 * `false` to deny, `undefined` when the policy opts out of this write; throws
 * on a relation predicate (unsupported in write policies). Pulled out of
 * {@link evaluateWrite}'s loop so each branch stays flat.
 */
const evaluateWritePolicy = <Context>(policy: Policy<Context>, context: PolicyContext<Context>, nextRow?: Record<string, unknown>): boolean | undefined => {
    // A forbid has no allowing verdict to give, only a refusal. It is re-run on the
    // post-image like any update policy, so a patch cannot move a row into what it forbids.
    if (policy.effect === "forbid") {
        const refused =
            forbidRefuses(decide(policy, context), context.row) ||
            (nextRow !== undefined && forbidRefuses(decide(policy, { ...context, row: nextRow }), nextRow));

        return refused ? false : undefined;
    }

    const decision = decide(policy, context);

    // An opted-out policy has no verdict, so it can neither allow the write nor
    // satisfy the op's default-DENY on its own. It still vetoes an update whose
    // post-image it refuses: opting out of the old row is no licence to let a
    // patch move the row into a state the policy denies.
    if (decision === undefined) {
        return nextRow === undefined || satisfiesPostImage(policy, context, nextRow) ? undefined : false;
    }

    if (decision === true) {
        // USING passed. For updates we still enforce the
        // WITH-CHECK post-image: a boolean policy (e.g. `row.ownerId ===
        // userId`) reads the PRE-image, so a `true` here only says
        // the old row qualified — it can't catch a patch that reassigns the
        // very column the policy depends on. Re-evaluate the same policy against
        // the post-image and deny if the resulting row no longer qualifies,
        // matching the `WhereInput` branch's semantics below.
        return nextRow === undefined || satisfiesPostImage(policy, context, nextRow);
    }

    if (decision === false) {
        return false;
    }

    // Relation-crossing predicates need a child fetch the in-memory evaluator
    // can't perform — reject loudly instead of silently denying.
    if (containsRelationPredicate(decision)) {
        throw new LunoraError(
            "RELATION_PREDICATE_UNSUPPORTED",
            "relation predicates are not supported in write policies; use a read policy or a flat column check",
        );
    }

    // WhereInput predicate — the row qualifies only if it matches. Without a
    // row to evaluate against we deny (safer default; in practice the wrapper
    // always supplies the candidate or pre-write row, so this is defensive).
    if (!context.row || !matchesWhere(context.row, decision)) {
        return false;
    }

    // WITH CHECK: the resulting row must also satisfy the policy, so an update
    // cannot reassign the row out of the caller's tenant.
    return nextRow === undefined || matchesWhere(nextRow, decision);
};

/**
 * Evaluate write policies for a `(table, op)` pair. Returns `true` to allow
 * the write, `false` to deny. The convention is "every matching write policy
 * must allow" — the most restrictive policy wins, mirroring SQL RLS.
 *
 * Decision semantics (per policy, see {@link evaluateWritePolicy}):
 *
 * - `true` → allow.
 * - `false` → deny (`LunoraError("FORBIDDEN")` at the call site).
 * - `WhereInput` → allow only when the candidate row (insert) or pre-write row
 * (update/delete) matches the predicate; a mismatch denies the write. Evaluated
 * by {@link matchesWhere} with the same operator set as the SQL compiler
 * (`eq`/`ne`/`in`/`notIn`/`lt`/`lte`/`gt`/`gte`/`isNull`/`contains` +
 * `AND`/`OR`/`NOT`). A predicate without a row to evaluate (defensive case —
 * the wrapper always passes one) denies.
 * - `undefined` → policy opts out; doesn't count as a decision. When every
 * policy for the op opts out, the op has no applicable policy and the
 * default-DENY below applies.
 * - a `forbid(...)` policy → denies the rows it refuses and is otherwise silent;
 * it never counts as the op's allowing policy, so a forbid alone still denies.
 *
 * Default-DENY: once a table participates in RLS (has any policy attached) a
 * write op with NO matching write policy is denied. Read policies do NOT
 * authorize writes — a table that declares only read policies would otherwise
 * allow any caller to patch/delete its rows by id (cross-tenant write).
 * Authors must declare an explicit `insert`/`update`/`delete` policy for every
 * write op they want to permit on a policy-gated table.
 *
 * WITH CHECK: for update ops the policy is evaluated against BOTH the pre-write
 * row (USING) and, when supplied, the post-image `nextRow` (WITH CHECK) so it
 * cannot be satisfied by the old row while the patch reassigns the row to
 * another tenant. This holds for `WhereInput` predicates AND boolean policies
 * (e.g. `row.ownerId === userId`) — the boolean is re-derived from the
 * post-image, not just the pre-image, via {@link satisfiesPostImage}.
 *
 * SYSTEM-FIELD LIMITATION (insert): on `insert` the candidate `context.row`
 * is the caller's document BEFORE the writer stamps `_id` / `_creationTime`
 * downstream (those are assigned by `@lunora/do`/`@lunora/d1` after the policy
 * runs). So an insert policy whose `when` returns a `WhereInput` referencing
 * `_id` or `_creationTime` cannot match — the field is absent on the candidate
 * — and the insert is DENIED. Author insert policies against user-supplied
 * fields (`ownerId`, `tenantId`, …), not writer-assigned system fields. Update
 * / delete policies do see system fields (the pre-write row is fully stamped).
 */
const evaluateWrite = <Context>(
    policies: ReadonlyArray<Policy<Context>>,
    op: Exclude<Policy["on"], "read">,
    context: PolicyContext<Context>,
    nextRow?: Record<string, unknown>,
): boolean => {
    let sawApplicablePolicy = false;

    // Forbids first, so the policy a request stops at is a forbid whenever one refuses
    // (the verdict is the same in any order; explainAccess reports the refusal it stopped at).
    for (const policy of forbidsFirst(policies, (entry) => entry)) {
        if (policy.on !== op) {
            continue;
        }

        const verdict = evaluateWritePolicy(policy, context, nextRow);

        if (verdict === false) {
            return false;
        }

        if (verdict === true) {
            sawApplicablePolicy = true;
        }
    }

    // Participating table, no applicable write policy for this op → deny.
    return sawApplicablePolicy;
};

/** The complete set of own keys a `CountArgs` options bag may carry. */
const COUNT_ARGS_KEYS = new Set(["baseWhere", "relationBaseWhere", "restrictsCounts", "where"]);

/**
 * Whether `value` carries the options type expected for `CountArgs` key `key`:
 * `restrictsCounts` is a boolean, `relationBaseWhere` a function, and
 * `where`/`baseWhere` a `WhereInput` object. `undefined` always passes (an
 * explicitly-undefined option is still an option). A scalar/operator-bag value
 * under a reserved-looking key means the caller named a column, not an option.
 */
const isCountArgsValue = (key: string, value: unknown): boolean => {
    if (value === undefined) {
        return true;
    }

    if (key === "restrictsCounts") {
        return typeof value === "boolean";
    }

    if (key === "relationBaseWhere") {
        return typeof value === "function";
    }

    // `where` / `baseWhere` carry a `WhereInput` tree — an object.
    return isPlainObject(value);
};

/**
 * Distinguish a `CountArgs` options bag from a legacy `count(table, where)`
 * `WhereInput` whose predicate happens to name a column `where` / `baseWhere` /
 * `restrictsCounts`. A real options bag is shaped like options, not like a
 * field predicate: it is non-empty, every own key is a known `CountArgs` key,
 * AND every value carries the options type (see {@link isCountArgsValue}). A
 * `WhereInput` such as `{ where: "draft" }` (scalar value) or
 * `{ restrictsCounts: { gt: 3 } }` (column named `restrictsCounts` with an
 * operator bag) fails the shape check and is treated as the predicate it is.
 */
const looksLikeCountArgs = (argument: Record<string, unknown>): boolean => {
    const keys = Object.keys(argument);

    if (keys.length === 0) {
        return false;
    }

    return keys.every((key) => COUNT_ARGS_KEYS.has(key) && isCountArgsValue(key, argument[key]));
};

/**
 * Tolerantly read the count argument: either a `WhereInput` (legacy) or a
 * `CountArgs` options bag. We never strip caller-supplied `baseWhere`; we
 * AND-merge the RLS one on top.
 */
const intoCountArgs = (argument: CountArgs | undefined | WhereInput): CountArgs => {
    if (argument === undefined) {
        return {};
    }

    if (isPlainObject(argument) && looksLikeCountArgs(argument)) {
        return argument as CountArgs;
    }

    return { where: argument as WhereInput };
};

/**
 * Whether a computed read base actually narrows the rows a caller sees.
 * `undefined` is "no policy predicate"; an EMPTY `WhereInput` is a predicate
 * that matches every row, which {@link mergeBaseWhere} already drops on the
 * floor — so the two are the same answer, and the count/rank fail-closed guard
 * has to agree with the merge or a `when: () => ({})` policy would block counts
 * it does not restrict.
 */
const narrowsReads = (baseWhere: undefined | WhereInput): baseWhere is WhereInput => baseWhere !== undefined && Object.keys(baseWhere).length > 0;

/** AND together the per-step read bases of one table; `undefined` when no step contributed a predicate. */
const intersectBaseWheres = (predicates: WhereInput[]): undefined | WhereInput => {
    if (predicates.length === 0) {
        return undefined;
    }

    return predicates.length === 1 ? predicates[0] : { AND: predicates };
};

const mergeBaseWhere = (caller: undefined | WhereInput, injected: undefined | WhereInput): undefined | WhereInput => {
    if (!narrowsReads(injected)) {
        return caller;
    }

    if (!caller || Object.keys(caller).length === 0) {
        return injected;
    }

    return { AND: [injected, caller] };
};

/**
 * Build a writer that intercepts table-scoped reads/writes against the
 * underlying `DatabaseWriterLike`, applying the policy evaluator on every
 * call. The wrapper is a fresh closure per request so the evaluator sees the
 * current `ctx`.
 *
 * Two writers flow in to make secure-by-default airtight:
 *
 * - `base` — the writer the procedure was handed as `ctx.db`. Under a
 * `.rls("required")` schema this is the GUARDED writer (denies any non-public
 * table). Its per-table facade entries are glued on here, so
 * `copyDatabaseEntries` carries them. Every NON-policy table routes through
 * `base`, so a protected table with no policy stays denied even inside an RLS procedure —
 * you must declare a policy to reach it.
 * - `raw` — the unwrapped writer (recovered via {@link RLS_UNWRAP_SYMBOL}, or
 * `base` itself when unguarded). POLICY tables route through `raw` so the
 * middleware's own policy-filtered reads/writes and membership probes don't
 * trip the guard. For a non-guarded (non-`required`) schema `base === raw`, so
 * the routing is a no-op and behavior is identical to before.
 *
 * `steps` is the WHOLE `.use(rls(...))` chain so far, not just this step's
 * bundle: a second step rebuilds the wrapper over the same `base`/`raw` pair
 * with its own step appended, so reads AND-compose and a write must satisfy
 * every step (see `readBase` and `allowsWrite` below). Rebuilding rather than
 * nesting is what keeps guard routing right — nesting would send a table only
 * the SECOND step gates back through the first wrapper, which knows nothing
 * about it and would hand it to the guard.
 */
const wrapDatabase = (base: RlsDatabase, raw: RlsDatabase, steps: ReadonlyArray<RlsStep>): RlsDatabase => {
    /**
     * Every table any step in the chain gates. Replaces a single step's
     * `perTable.has`.
     *
     * One step is the overwhelming majority of chains, and its `perTable` is
     * already a keyed Map — so reuse it rather than copying its keys through an
     * intermediate array into a fresh Set on every wrapper install (i.e. on every
     * guarded query). Measured at ~17% of this path before the fast path.
     */
    const [onlyStep] = steps;
    const policyTables: ReadonlyMap<string, unknown> | ReadonlySet<string> =
        steps.length === 1 && onlyStep !== undefined ? onlyStep.perTable : new Set<string>(steps.flatMap((step) => [...step.perTable.keys()]));

    /**
     * Cached effective read `baseWhere` per table. Cached for the lifetime
     * of one wrapped writer — i.e. one request — so a single procedure
     * doesn't re-evaluate the same policy chain on every read.
     */
    const readBaseCache = new Map<string, { baseWhere: undefined | WhereInput; restricts: boolean }>();

    /**
     * The effective read filter for a table across the WHOLE chain.
     *
     * Within one `rls()` step the table's read policies OR (any matching policy
     * reveals the row — {@link computeReadBaseWhere}). Across steps they AND:
     * each `.use(rls(...))` is an additional restriction the request has to
     * satisfy, exactly like stacking two `WHERE` clauses. A step that grants
     * unrestricted access (`true`) contributes no predicate, so it narrows
     * nothing; a step that denies contributes the FALSE sentinel and the AND
     * denies.
     *
     * `restricts` says "some step declares a read policy on this table", which
     * is what decides guard routing ({@link route}). It is deliberately NOT the
     * same question as "is the result narrowed" — an allow-all policy on a
     * protected table restricts nothing yet must still route around the guard.
     */
    const readBase = (tableName: string): { baseWhere: undefined | WhereInput; restricts: boolean } => {
        const cached = readBaseCache.get(tableName);

        if (cached) {
            return cached;
        }

        const predicates: WhereInput[] = [];
        let restricts = false;

        for (const step of steps) {
            const policies = step.perTable.get(tableName);

            if (!policies || policies.length === 0 || !policies.some((policy) => policy.on === "read")) {
                continue;
            }

            restricts = true;

            const stepBaseWhere = computeReadBaseWhere(policies, step.context);

            if (stepBaseWhere !== undefined) {
                predicates.push(stepBaseWhere);
            }
        }

        const result = { baseWhere: intersectBaseWheres(predicates), restricts };

        readBaseCache.set(tableName, result);

        return result;
    };

    /**
     * Run the write policies of every step that gates `tableName` for `op`.
     * ALL of them must allow — the same "most restrictive wins" rule
     * {@link evaluateWrite} applies within a step, lifted across the chain, so a
     * second `.use(rls(...))` can only ever narrow what the first permits.
     *
     * A step whose policy bundle never names the table abstains: it neither
     * grants nor denies. Note the corollary — a step that DOES name the table
     * but declares no policy for this `op` denies it (`evaluateWrite`'s
     * default-DENY), so chaining a read-only bundle with a write bundle over the
     * same table denies the write. Declare the write policy in the same step
     * that gates the table.
     */
    const allowsWrite = (tableName: string, op: Exclude<Policy["on"], "read">, row: Record<string, unknown>, nextRow?: Record<string, unknown>): boolean => {
        for (const step of steps) {
            const policies = step.perTable.get(tableName);

            if (policies && !evaluateWrite(policies, op, { ...step.context, row }, nextRow)) {
                return false;
            }
        }

        return true;
    };

    /**
     * The verdict a cascade takes on each holder row it reaches: that table's forbids, joined with the caller's own.
     * A removal (`next` absent) meets the delete forbids; a `set null` rewrite meets the update forbids, on the row it
     * would store. Only the forbids: a cascade is the schema's `onDelete` rule, which the parent's delete policy
     * already let run, so a holder table needs no grant of its own; but nothing changes a row a forbid protects.
     */
    const cascadeVerdict =
        (caller: CascadeVerifier | undefined): CascadeVerifier =>
        (tableName, row, next) => {
            const op = next === undefined ? "delete" : "update";

            for (const step of steps) {
                for (const policy of step.perTable.get(tableName) ?? []) {
                    if (policy.effect === "forbid" && policy.on === op && evaluateWritePolicy(policy, { ...step.context, row }, next) === false) {
                        return false;
                    }
                }
            }

            return caller === undefined || caller(tableName, row, next);
        };

    /** The insert policy as a verdict the store takes on the row it writes, joined with the caller's own. */
    const insertVerdict = (tableName: string, caller: InsertVerifier | undefined): InsertVerifier | undefined =>
        bothRowVerify(caller, (row) => allowsWrite(tableName, "insert", row));

    /**
     * Route a READ to the writer that should service it. Uses `raw` (bypassing the
     * secure-by-default guard) only when the table has an active `on:"read"` policy
     * — i.e. `readBase(table).restricts` is true — because that read is authorized
     * and filtered by the policy `baseWhere`. Otherwise it routes to the guarded
     * `base`: a protected table that appears in the bundle only via a WRITE policy
     * has no read policy, so it must fail closed under `.rls("required")` rather
     * than returning every row unfiltered, while a `.public()` table passes
     * through. This keeps read routing in fail-closed parity with `guardWriter` and
     * `shape-read-base.ts`; writes route via `gateById`/insert, not this router.
     */
    const route = (tableName: string): RlsDatabase => (readBase(tableName).restricts ? raw : base);

    const relationGuard = (base as unknown as Record<PropertyKey, unknown>)[RLS_RELATION_GATE_SYMBOL] as
        | { gate: (tableName: string) => void; trust: (filter: object) => void }
        | undefined;

    /**
     * The read filter for a TARGET table, attached to every read so `@lunora/do`'s
     * `resolveWith` can enforce a child table's read policy when it's loaded as a
     * `with` relation (or `_count`). It returns the SAME `baseWhere` a top-level
     * read of that table would get — so a relation read matches a direct read,
     * closing the RLS bypass where `findMany({ with: { child: true } })` would
     * otherwise return the child's rows unfiltered. `undefined` for tables with
     * no restricting policy.
     *
     * A child no step has a read policy for goes through the guard's gate, as a
     * direct read of it would: the parent may have routed to `raw`, and the
     * engine loads children from there, so `undefined` would read as "every
     * row". It throws rather than filtering to nothing because the engine only
     * asks for relations the caller named, and an empty child set would make a
     * relation predicate such as `every` vacuously true.
     */
    const relationReadFilter = (table: string): undefined | WhereInput => {
        const { baseWhere, restricts } = readBase(table);

        if (!restricts) {
            relationGuard?.gate(table);
        }

        return baseWhere;
    };

    relationGuard?.trust(relationReadFilter);
    relationReadBases.set(relationReadFilter, readBase);

    /**
     * The relation read filter for a read that arrived carrying another `rls()` step's filter. A
     * `mask()` between two steps ends the chain (see {@link RLS_CHAIN_SYMBOL}), so the later step
     * wraps the mask and its filter reaches this step only as the read's `relationBaseWhere`.
     * Replacing it would drop that step's child policies; instead both steps answer for every
     * child: their read bases AND, as `.use(rls(...))` steps do on a direct read, and a child
     * neither step restricts still goes through the guard's gate. Only a filter an `rls()` step
     * minted is honoured — one a caller passes has no entry in {@link relationReadBases}.
     */
    const relationFilterFor = (incoming: unknown): ((table: string) => undefined | WhereInput) => {
        const outer = typeof incoming === "function" ? relationReadBases.get(incoming) : undefined;

        if (outer === undefined) {
            return relationReadFilter;
        }

        const composedBase = (table: string): { baseWhere: undefined | WhereInput; restricts: boolean } => {
            const own = readBase(table);
            const theirs = outer(table);

            return {
                baseWhere: intersectBaseWheres([own.baseWhere, theirs.baseWhere].filter((predicate) => narrowsReads(predicate))),
                restricts: own.restricts || theirs.restricts,
            };
        };
        const composed = (table: string): undefined | WhereInput => {
            const { baseWhere, restricts } = composedBase(table);

            if (!restricts) {
                relationGuard?.gate(table);
            }

            return baseWhere;
        };

        relationGuard?.trust(composed);
        relationReadBases.set(composed, composedBase);

        return composed;
    };

    /**
     * Resolve the raw row for `table`'s `id` and whether that table is policy-gated. The owner is the named table,
     * so a foreign id resolves to absent. A `.global()` table is included: the writer's D1 fallback reaches it.
     * `row` is `null` when the id doesn't exist. `tableName` is `undefined` when the table has no policy (no policy
     * applies → callers fall through unrestricted). The unguarded `raw` writer is read so policy enforcement on
     * writes doesn't recurse through itself.
     */
    const locateRow = async (table: string, id: string): Promise<{ row: null | Record<string, unknown>; tableName: string | undefined }> => {
        const row = await raw.get(table, id);

        if (!row) {
            // eslint-disable-next-line unicorn/no-null -- absent row mirrors @lunora/do's writer null sentinel
            return { row: null, tableName: undefined };
        }

        return { row, tableName: policyTables.has(table) ? table : undefined };
    };

    /**
     * Resolve the row for an id with no table named, for the `lookupById` seam only: the shard-local index answers
     * in one round-trip, and a miss (every `.global()` row) probes the policy tables with `findFirst`, which also
     * returns the row.
     */
    const locateRowAnyTable = async (id: string): Promise<{ row: null | Record<string, unknown>; tableName: string | undefined }> => {
        if (raw.lookupById) {
            // Read through the UNGUARDED `raw` writer: this is a policy-evaluation
            // probe, not caller-visible data, so it must not be denied by the
            // secure-by-default guard.
            const located = await raw.lookupById(id);

            if (located) {
                // Owned by a table that isn't policy-gated → tableName undefined.
                return { row: located.row, tableName: policyTables.has(located.tableName) ? located.tableName : undefined };
            }
        }

        // Unpinned, and the seam did not answer: probe the policy tables. Ids are
        // globally unique, so at most one hits; settle them in parallel. The probe
        // returns the row too, which is why a `.global()` row in a policy table still
        // gets its policy checked here.
        const probeTables = [...policyTables.keys()];
        const probes = await Promise.all(
            probeTables.map(async (tableName) => {
                const probe = await raw.findFirst(tableName, { limit: 1, where: { _id: id } });

                return probe?.["_id"] === id ? { row: probe, tableName } : undefined;
            }),
        );
        const hit = probes.find((entry): entry is { row: Record<string, unknown>; tableName: string } => entry !== undefined);

        if (!hit) {
            // eslint-disable-next-line unicorn/no-null -- absent row mirrors @lunora/do's writer null sentinel
            return { row: null, tableName: undefined };
        }

        return { row: hit.row, tableName: hit.tableName };
    };

    /**
     * Locate the policy-gated table that owns `id` (for the write gate). Thin
     * wrapper over {@link locateRow} that drops the unguarded-row case — a write
     * to a row in no policy-gated table needs no policy check. A table without a
     * policy is answered before the read: the gate takes the same branch whether
     * or not its row exists, so the read would decide nothing and only cost a
     * point read (a D1 round trip on a `.global()` table).
     */
    const findRowTable = async (
        table: string,
        id: string,
        prefetched?: LocatedRow,
    ): Promise<undefined | { row: Record<string, unknown>; tableName: string }> => {
        if (!policyTables.has(table)) {
            return undefined;
        }

        const located = prefetched ?? (await locateRow(table, id));

        return located.row && located.tableName !== undefined ? { row: located.row, tableName: located.tableName } : undefined;
    };

    /**
     * Locate the rows of a batch together. Each `locateRow` is a `get`, and a remote writer answers the `get`s it sees
     * in one tick with a single read; awaiting them one at a time pays a round trip per id. The decisions still run
     * in input order over the rows read here, before any write, so the first denied id is the one reported. A table
     * without a policy needs no read at all, so it gets an empty map.
     */
    const locateRowsOf = async (table: string, ids: ReadonlyArray<string>): Promise<ReadonlyMap<string, LocatedRow>> => {
        if (!policyTables.has(table)) {
            return new Map();
        }

        const unique = [...new Set(ids)];
        const located = await Promise.all(unique.map(async (id) => [id, await locateRow(table, id)] as const));

        return new Map(located);
    };

    /** The row `patch` leaves, as the store writes it: a `null` that removes its column leaves no key behind. */
    const previewPatchedRow = (table: string, patch: Record<string, unknown>, current: Record<string, unknown>): Record<string, unknown> => {
        const next = { ...current, ...previewPatch(patch, current) };

        removeUnsetColumns(raw.unsetOnNullFields?.get(table), patch, next);

        return next;
    };

    /**
     * Refuse a repeated id's patch the policy would deny, before the batch writes anything. Each repeat is checked on
     * the row the earlier patches of its id would leave, so a later patch sees what it would really see, and an
     * atomic operator adds up across the repeats. A row this cannot see (absent, or in a table without a policy)
     * is left to the single-patch gate that runs after the batch.
     */
    const refuseDeniedRepeats = (
        table: string,
        repeated: ReadonlyArray<{ id: string; patch: Record<string, unknown> }>,
        located: ReadonlyMap<string, LocatedRow>,
    ): void => {
        if (!policyTables.has(table)) {
            return;
        }

        const simulated = new Map<string, Record<string, unknown>>();

        for (const entry of repeated) {
            const current = simulated.get(entry.id) ?? located.get(entry.id)?.row;

            if (!current) {
                continue;
            }

            const next = previewPatchedRow(table, entry.patch, current);

            if (!allowsWrite(table, "update", current, next)) {
                // Same table-agnostic message as `decideById`.
                throw new LunoraError("FORBIDDEN", "update denied by policy");
            }

            simulated.set(entry.id, next);
        }
    };

    /**
     * The ids of `ids` that a read of `tableName` by this caller returns: the same routing and read filter every
     * other read here takes. Under `.rls("required")` a table with no read policy makes the guarded read throw,
     * which for this question means "none are readable".
     */
    const readableIds = async (tableName: string, ids: ReadonlyArray<string>): Promise<ReadonlySet<string>> => {
        try {
            const { page } = await route(tableName).findMany(tableName, {
                baseWhere: readBase(tableName).baseWhere,
                limit: ids.length,
                relationBaseWhere: relationReadFilter,
                where: { _id: { in: [...ids] } },
            });

            return new Set(page.map((row: Record<string, unknown>) => String(row["_id"])));
        } catch (error) {
            if (isLunoraError(error) && error.code === "RLS_REQUIRED") {
                return new Set();
            }

            throw error;
        }
    };

    const isVisibleToReader = async (tableName: string, id: string): Promise<boolean> => {
        try {
            const row = await route(tableName).findFirst(tableName, {
                baseWhere: readBase(tableName).baseWhere,
                relationBaseWhere: relationReadFilter,
                where: { _id: id },
            });

            return row !== null;
        } catch (error) {
            if (isLunoraError(error) && error.code === "RLS_REQUIRED") {
                return false;
            }

            throw error;
        }
    };

    /**
     * The foreign keys a write of `document` to row `id` sets (against the row as it stands, `stored`): `[edge, parent id]`.
     * The row's own id comes from the call, never from `document["_id"]`: outside a trusted import the store ignores that
     * one, so a caller could name any row there.
     */
    const writtenForeignKeys = (
        tableName: string,
        edges: ReadonlyArray<RelationEdgeLike>,
        document: Record<string, unknown>,
        id: string | undefined,
        stored: Record<string, unknown> | undefined,
    ): [RelationEdgeLike, string][] => {
        const written: [RelationEdgeLike, string][] = [];

        for (const edge of edges) {
            const value = document[edge.column];

            // The writer's own check skips these too: an unchanged key, and a reference to the row's own `_id`.
            if (typeof value === "string" && stored?.[edge.column] !== value && !(edge.targetTable === tableName && id === value)) {
                written.push([edge, value]);
            }
        }

        return written;
    };

    /**
     * The foreign keys `entries` write along `edges` whose parent this caller cannot read, hidden or absent. `stored` is
     * the row as it stands, so an unchanged key is not re-judged. One read per parent table covers the whole batch.
     */
    const unreadableParents = async (
        tableName: string,
        edges: ReadonlyArray<RelationEdgeLike>,
        entries: ReadonlyArray<ParentCheckEntry>,
    ): Promise<[RelationEdgeLike, string][]> => {
        const written: [RelationEdgeLike, string][] = [];

        for (const { document, id, stored } of entries) {
            if (edges.length === 0) {
                break;
            }

            let keys = writtenForeignKeys(tableName, edges, document, id, stored);

            // A row of a table with no policy of its own is not located by the update gate, so its stored image is
            // read here, and only when a key would otherwise be judged: an unchanged key is not re-judged.
            if (keys.length > 0 && stored === undefined && id !== undefined) {
                // eslint-disable-next-line no-await-in-loop -- one read of the stored row, only for a write that sets a key
                const current = await raw.get(tableName, id);

                keys = writtenForeignKeys(tableName, edges, document, id, current ?? undefined);
            }

            written.push(...keys);
        }

        const idsByParent = new Map<string, Set<string>>();

        for (const [edge, value] of written) {
            idsByParent.set(edge.targetTable, (idsByParent.get(edge.targetTable) ?? new Set()).add(value));
        }

        const readable = new Map<string, ReadonlySet<string>>();

        for (const [parent, ids] of idsByParent) {
            // eslint-disable-next-line no-await-in-loop -- one read per parent table
            readable.set(parent, await readableIds(parent, [...ids]));
        }

        return written.filter(([edge, value]) => readable.get(edge.targetTable)?.has(value) !== true);
    };

    /** The error the writer gives an absent parent, for a hidden one to be refused with too. */
    const missingParentError = (edge: RelationEdgeLike, value: string): LunoraError =>
        new LunoraError("VALIDATION_ERROR", `${edge.name} references ${edge.targetTable} row "${value}", which does not exist`);

    /**
     * Refuse a written foreign key whose parent this caller cannot read, with the error the writer gives an absent
     * parent. The writer's own existence check runs in raw SQL, so without this a hidden parent answers `ok` where
     * an absent id answers a validation error (an existence oracle), and a raw key attaches a row to a parent the
     * caller has no right to see (`connect` already refuses that). Only keys the writer itself checks are
     * considered (`checkedForeignKeys`), and only against parents with a read policy: a table without one keeps
     * the writer's behaviour. A parent that does not exist is left to the writer's own check, which runs after a
     * `before` trigger that may create it and gives the same error.
     */
    const assertParentsReadable = async (tableName: string, entries: ReadonlyArray<ParentCheckEntry>): Promise<void> => {
        const edges = (base.checkedForeignKeys?.get(tableName) ?? []).filter((edge) => readBase(edge.targetTable).restricts);

        for (const [edge, value] of await unreadableParents(tableName, edges, entries)) {
            // eslint-disable-next-line no-await-in-loop -- only a key the caller cannot read, and only to tell hidden from absent
            if ((await raw.get(edge.targetTable, value)) !== null) {
                throw missingParentError(edge, value);
            }
        }
    };

    /**
     * The check of {@link assertParentsReadable} for a write whose foreign keys the writer does not check:
     * `insertManyUnsafe`, and an `insert` or `replace` with `allowExplicitId`. An absent parent is refused here too,
     * since refusing only the hidden one would tell them apart. It applies where the read policy narrows the parent
     * table: a caller that reads all of it learns nothing, and its import may write a child before its parent. A parent
     * the write itself inserts, under an explicit id in `insertedIds`, is about to exist and is not refused.
     */
    const assertUncheckedParentsReadable = async (
        tableName: string,
        entries: ReadonlyArray<ParentCheckEntry>,
        insertedIds: ReadonlySet<unknown> = new Set(),
    ): Promise<void> => {
        const edges = (base.checkedForeignKeys?.get(tableName) ?? []).filter((edge) => narrowsReads(readBase(edge.targetTable).baseWhere));

        for (const [edge, value] of await unreadableParents(tableName, edges, entries)) {
            const inserted = edge.targetTable === tableName && insertedIds.has(value);

            // eslint-disable-next-line no-await-in-loop -- only an id of this very batch, which may name a hidden row
            if (!inserted || (await raw.get(edge.targetTable, value)) !== null) {
                throw missingParentError(edge, value);
            }
        }
    };

    const assertInsertParentsReadable = async (
        tableName: string,
        document: Record<string, unknown>,
        options: undefined | { allowExplicitId?: boolean; clientId?: string },
    ): Promise<void> =>
        options?.allowExplicitId === true
            ? // The store keys the row by `clientId` first, so `_id` names it only without one.
              assertUncheckedParentsReadable(tableName, [{ document }], new Set([options.clientId ?? document["_id"]]))
            : assertParentsReadable(tableName, [{ document }]);

    /**
     * Locate the row + table and evaluate the matching write policy against the
     * pre-write row (and the post-image for updates), choosing the writer that
     * performs the mutation; `gateById` then performs it. Split from the write so
     * `deleteMany`/`patchMany` can decide every id before writing any. Shared by
     * `delete`/`patch`/`replace` so the three id-keyed write paths agree on deny
     * semantics and on the "no policy → pass through" fast path.
     *
     * `computeNextRow`, when supplied (patch/replace), yields the WITH-CHECK
     * post-image so a policy can't be satisfied by the old row while the write
     * reassigns it to another tenant.
     *
     * TOCTOU note: the locate → policy-check → `perform()` sequence is not
     * atomic — a concurrent write to the same row can land between the policy
     * decision and the mutation. The underlying writer guards the actual data
     * race with optimistic concurrency (raising `ConflictError` on a clobbered
     * row), which bounds this window; the policy verdict itself is still taken
     * against the pre-write snapshot. A fully atomic check requires a storage
     * transaction primitive the generic writer interface does not expose.
     */
    const decideById = async (
        table: string,
        id: string,
        op: Exclude<Policy["on"], "insert" | "read">,
        computeNextRow?: (preRow: Record<string, unknown>) => Record<string, unknown>,
        prefetched?: LocatedRow,
    ): Promise<{ owner: string | undefined; row?: Record<string, unknown>; writer: RlsDatabase }> => {
        const located = await findRowTable(table, id, prefetched);

        if (!located) {
            // The id is in no policy-gated table (a non-policy table or absent).
            // Route through the GUARDED `base` so a protected, policy-less table
            // is denied (secure-by-default) and a `.public()` / absent one passes
            // through. For a non-guarded schema `base === raw`, so this is a
            // plain write.
            return { owner: undefined, writer: base };
        }

        const nextRow = computeNextRow ? computeNextRow(located.row) : undefined;

        if (!allowsWrite(located.tableName, op, located.row, nextRow)) {
            // Reject the denied write with FORBIDDEN — the intended, tested
            // contract for an authorized-but-policy-denied mutation. SECURITY:
            // do NOT interpolate the owning table name into the message (it was
            // formerly `${op} on "${located.tableName}" denied by policy`) — an
            // attacker holding a candidate id could otherwise learn which table
            // a hidden record lives in. The generic message is table-agnostic.
            throw new LunoraError("FORBIDDEN", `${op} denied by policy`);
        }

        // Policy table, write authorized: perform on the UNGUARDED `raw` writer
        // (the guard would otherwise deny this protected table).
        return { owner: located.tableName, row: located.row, writer: raw };
    };

    const gateById = async <R>(
        table: string,
        id: string,
        op: Exclude<Policy["on"], "insert" | "read">,
        perform: (writer: RlsDatabase, tableName?: string) => Promise<R>,
        computeNextRow?: (preRow: Record<string, unknown>) => Record<string, unknown>,
    ): Promise<R> => {
        const { owner, writer } = await decideById(table, id, op, computeNextRow);

        return perform(writer, owner);
    };

    /**
     * Is the row already soft-deleted, per the writer's published `softDeleteFields`?
     *
     * This is a second line of defence, NOT the read scope that normally excludes a tombstone: the re-location
     * reads below go through the object-form `findFirst`, which already ANDs the table's soft-delete scope. A
     * conforming writer therefore never returns a tombstone here, making this a no-op for it — it only bites a
     * writer whose list read does not apply that scope. A forced physical delete (`{ hard: true }`) targets the
     * row regardless of the marker, so it is never treated as gone. A table with no `.softDelete()`, or a
     * writer that publishes no map, has no marker.
     */
    const isSoftDeleted = (tableName: string, row: Record<string, unknown>, deleteOptions: undefined | { hard: boolean }): boolean => {
        if (deleteOptions?.hard === true) {
            return false;
        }

        return isRowSoftDeleted(base.softDeleteFields, tableName, row);
    };

    /**
     * Re-locate one row of `tableName` and delete it on its fresh image; `false` when the read does not find it.
     *
     * `gated` says whether the table carries a policy. A gated row is re-located through the unguarded `raw`
     * (the evaluator must see the protected row); a policy-less row is re-located and deleted through the
     * guarded `base`, exactly as the fast path deletes it.
     *
     * The fresh read is the page read's scope re-applied: by id under the table's read scope (and, on that
     * read's own relation hops, the child read filter) plus, for `deleteWhere`, the caller's `where`. It runs
     * through the SQL path so it folds exactly as the page did — a JS re-evaluation would diverge (`contains`,
     * for one, is case-sensitive in the in-memory matcher and folded in SQL). A row the read no longer finds
     * has left the erase's scope (deleted, reassigned, or filtered out by a concurrent write) and is skipped,
     * so the delete policy is taken only on a row still in scope, where it denies loudly. A `{ hard: true }`
     * erase relaxes the soft-delete scope (`includeDeleted`) so it can reach — and physically remove — a row an
     * earlier delete of the page soft-deleted; the scopes still apply.
     */
    const deleteLocated = async (
        id: string,
        tableName: string,
        gated: boolean,
        deleteOptions: undefined | { hard: boolean },
        where?: WhereInput,
    ): Promise<boolean> => {
        const reader = gated ? raw : base;
        const row = await reader.findFirst(tableName, {
            ...(gated ? { baseWhere: readBase(tableName).baseWhere } : {}),
            ...(deleteOptions?.hard === true ? { includeDeleted: true } : {}),
            limit: 1,
            relationBaseWhere: relationReadFilter,
            where: where === undefined ? { _id: id } : mergeBaseWhere(where, { _id: id }),
        });

        if (!row || isSoftDeleted(tableName, row, deleteOptions)) {
            return false;
        }

        if (gated && !allowsWrite(tableName, "delete", row)) {
            // Same table-agnostic message as `gateById`.
            throw new LunoraError("FORBIDDEN", "delete denied by policy");
        }

        // The row can change again before the store reads it, so the verdict goes with the delete, as on a single one.
        await reader.delete(tableName, id, {
            ...deleteOptions,
            verify: gated ? (current) => allowsWrite(tableName, "delete", current) : undefined,
            verifyCascade: cascadeVerdict(undefined),
        });

        return true;
    };

    /**
     * Delete the rows of `tableName` a policy-scoped read just returned. `gateById` would `locateRow` each id
     * again (one `lookupById`, or a `get` plus a `findFirst` probe on a miss) to learn the row and its table; a
     * chunked erase already holds both, so the delete verdict can be taken on that row image. The verdict is
     * still evaluated per row through `allowsWrite`, so a delete policy stricter than the read policy denies
     * exactly as before. A table with no policy runs the guarded `base`, as `gateById` does for an unlocated row.
     *
     * The page image is only trustworthy while the store serialises writes. Inside a mutation the DO holds one
     * open; an ACTION deliberately runs outside that boundary (its external I/O cannot be rolled back), and the
     * `.global()` / cascade / trigger tables `DatabaseWriterLike.deleteRereadTables` lists can change under an
     * `await` even inside a mutation. In either case a concurrent write could reassign a later row before its
     * delete, so each row is re-located through {@link deleteLocated} instead of trusting the image. `where`, when
     * given (`deleteWhere`), is the caller's filter — re-applied on the fresh row so a row that left it is skipped.
     */
    const deleteReadRows = async (tableName: string, rows: ReadonlyArray<Record<string, unknown>>, hard?: boolean, where?: WhereInput): Promise<number> => {
        const gated = policyTables.has(tableName);
        const writer = gated ? raw : base;
        const deleteOptions = hard === undefined ? undefined : { hard };
        // Re-locate when the store is not mid-transaction (an action, or a writer that cannot report it), or when
        // the writer lists this table as one whose page image can go stale (global / cascade / trigger).
        const reread = base.inTransaction?.() !== true || base.deleteRereadTables?.has(tableName) === true;
        let deleted = 0;

        for (const row of rows) {
            const id = String(row["_id"]);

            // The image read before the page began may be stale (see `reread`): locate the row again. A row an
            // earlier delete of this page already removed (a cascade, a trigger, another shard, a soft delete) or
            // one that no longer matches the caller's filter is skipped without touching any writer.
            if (reread) {
                // eslint-disable-next-line no-await-in-loop -- sequential, mirrors looped single deletes
                if (await deleteLocated(id, tableName, gated, deleteOptions, where)) {
                    deleted += 1;
                }

                continue;
            }

            if (gated && !allowsWrite(tableName, "delete", row)) {
                // Same table-agnostic message as `gateById`.
                throw new LunoraError("FORBIDDEN", "delete denied by policy");
            }

            // eslint-disable-next-line no-await-in-loop -- sequential, mirrors looped single deletes
            await writer.delete(tableName, id, { ...deleteOptions, verifyCascade: cascadeVerdict(undefined) });
            deleted += 1;
        }

        // Rows this call deleted: a row an earlier delete of the page (cascade/trigger), a concurrent write, or an
        // existing tombstone removed is not counted.
        return deleted;
    };

    /**
     * The update gate shared by `patch`, `patchIf` and `patchMany`. It checks the post-image the patch would
     * produce against the row the gate read, then hands the store a verdict to take again on the row IT reads:
     * the two can differ, and an atomic operator (`{ increment: 1 }`) or a retry makes the post-image depend on
     * which. Without the second check a policy could approve one post-image while a different one lands.
     */
    const decidePatchById = async (
        table: string,
        id: string,
        patch: Record<string, unknown>,
        prefetched?: LocatedRow,
    ): Promise<{ options: PatchWriteOptions; writer: RlsDatabase }> => {
        const { owner, row, writer } = await decideById(table, id, "update", (preRow) => previewPatchedRow(table, patch, preRow), prefetched);

        // After the update verdict, so a denial reads as before; before any write, so a refused key writes nothing.
        await assertParentsReadable(table, [{ document: patch, id, stored: row }]);

        return { options: { verify: owner === undefined ? undefined : (previous, next) => allowsWrite(owner, "update", previous, next) }, writer };
    };

    const gatePatchById = async <R>(
        table: string,
        id: string,
        patch: Record<string, unknown>,
        write: (writer: RlsDatabase, options: PatchWriteOptions) => Promise<R>,
    ): Promise<R> => {
        const { options, writer } = await decidePatchById(table, id, patch);

        return write(writer, options);
    };

    /**
     * Decided rows grouped by the writer that performs them, input order kept within each group. `base` comes
     * first: its guard still takes a table-level secure-by-default verdict at write time, and running it before
     * `raw` means that refusal, like a policy denial, lands before any write. Under a non-guarded schema
     * `base === raw`, so every row is one group.
     */
    const groupByWriter = <T>(decided: ReadonlyArray<{ item: T; writer: RlsDatabase }>): [RlsDatabase, T[]][] =>
        [...new Set([base, raw])]
            .map((writer): [RlsDatabase, T[]] => [writer, decided.filter((row) => row.writer === writer).map((row) => row.item)])
            .filter(([, items]) => items.length > 0);

    /**
     * Fail a count-of-partition read (`rank`/`rankBefore`/`rankPage`) closed
     * when the table's read policies NARROW the visible rows. These depend on
     * the full partition — a position or sorted page computed over rows the
     * policy hides would either undercount or leak, so under a narrowing policy
     * they're unsupported (the same `COUNT_RLS_UNSUPPORTED` constraint `count()`
     * enforces).
     *
     * The test is the computed base, not the mere presence of a policy. A read
     * policy that resolves to `true` for this request (`when: () => true`, an
     * admin branch, a permission grant) produces NO `baseWhere` — the partition
     * the caller sees is the whole partition, so the position and the page are
     * exact and there is nothing to fail closed about. Keying off "a read policy
     * exists" instead made every rank/count unreachable the moment a table was
     * governed at all, including from the very procedures the policy admits.
     *
     * Returns nothing on purpose: not throwing MEANS the base is unrestricted,
     * so there is no `baseWhere` for a caller to merge and each one forwards its
     * own `options` untouched.
     */
    const assertUnrestrictedReadBase = (tableName: string, method: string): void => {
        const { baseWhere } = readBase(tableName);

        if (narrowsReads(baseWhere)) {
            throw new LunoraError("COUNT_RLS_UNSUPPORTED", `${method}() is not supported on "${tableName}" inside an RLS-restricted context`);
        }
    };

    // `rankBefore`/`rankPageRows` are the two analytical methods that may be
    // absent (the D1/sql-store twin omits both) — captured here so
    // `optionalWriterOverride` below can narrow each without a non-null assertion.
    const baseRankBefore = base.rankBefore;
    const baseRankPageRows = base.rankPageRows;

    // The schema's edge set, hoisted so `related` below can narrow on it once
    // rather than per call. `undefined` ⇒ this writer declares no relation graph.
    const { relationEdges } = base;

    // Only the overrides: `copyDatabaseEntries` below supplies every other member from `base`.
    const wrapped = {
        async count(tableName, whereOrArgs) {
            const { baseWhere } = readBase(tableName);
            const args = intoCountArgs(whereOrArgs);

            return route(tableName).count(tableName, {
                ...args,
                baseWhere: mergeBaseWhere(args.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(args.relationBaseWhere),
                // Flagged only when the policies actually NARROW the table — the
                // writer refuses a count it cannot compute exactly, and an
                // allow-all policy leaves it exactly computable. Same test as
                // `assertUnrestrictedReadBase`; see its docblock.
                restrictsCounts: (args.restrictsCounts ?? false) || narrowsReads(baseWhere),
            });
        },

        delete: (table, id, options) =>
            gateById(table, id, "delete", async (writer, owner) => {
                // The verdict goes with the delete for the store to take again on the row it reads just before
                // removing it: the row can be handed to someone else after this check.
                const verify = bothRowVerify(options?.verify, owner === undefined ? undefined : (row) => allowsWrite(owner, "delete", row));

                return writer.delete(table, id, { ...options, verify, verifyCascade: cascadeVerdict(options?.verifyCascade) });
            }),

        async deleteAll(tableName, options) {
            // Chunked erase, RLS-honest: rows are resolved through the read-filtered
            // reader (so a row a policy hides is never touched) and each id is gated
            // exactly like a single `delete()`. Delegating to the underlying writer's
            // `deleteAll` would bypass both — it loops its OWN raw `delete`, not this
            // wrapper's — so this override is load-bearing, not a convenience.
            const chunkSize = Math.max(1, options?.chunkSize ?? DEFAULT_BATCH_LIMIT);
            const { baseWhere } = readBase(tableName);
            let deleted = 0;

            for (;;) {
                // eslint-disable-next-line no-await-in-loop -- chunked by design: one policy-visible page at a time
                const resolved = await route(tableName).findMany(tableName, {
                    baseWhere,
                    // A hard erase has to reach rows soft-deleted earlier, or it reports success with them still stored.
                    ...(options?.hard === true ? { includeDeleted: true } : {}),
                    limit: chunkSize,
                    relationBaseWhere: relationReadFilter,
                });
                const { page } = resolved;

                if (page.length === 0) {
                    break;
                }

                // `deleteReadRows` pins the delete to `tableName`: the rows are provably this table's, so a
                // re-location (when one is needed) probes only that table — a `.global()` pin still falls
                // through to D1 — and can never land on another table's row with the same id.
                // eslint-disable-next-line no-await-in-loop -- chunked by design: one policy-visible page at a time
                deleted += await deleteReadRows(tableName, page, options?.hard);

                if (page.length < chunkSize) {
                    break;
                }
            }

            return { deleted };
        },

        async deleteMany(table, ids, options) {
            assertBatchLimit(ids.length, options?.limit, "deleteMany");

            // Every id is located + policy-checked before any is deleted, so a denial throws the first denied
            // id's FORBIDDEN with nothing written, in an action too. A policy row's verdict then goes with its id
            // for the store to take again on the row it reads just before deleting it: the row can change after
            // this check, and the batched delete holds each such row to the read it decided on. `table` scopes
            // each id.
            const decided: { item: string; writer: RlsDatabase }[] = [];
            const verify = new Map<string, DeleteVerifier>();
            const located = await locateRowsOf(table, ids);

            for (const id of ids) {
                // eslint-disable-next-line no-await-in-loop -- each await settles on the row read above, with no I/O, so the first denied id is the one reported
                const { owner, writer } = await decideById(table, id, "delete", undefined, located.get(id));
                // An outer `rls()` step's verdict has to pass too, as on a single patch.
                const verdict = bothRowVerify(options?.verify?.get(id), owner === undefined ? undefined : (row) => allowsWrite(owner, "delete", row));

                if (verdict !== undefined) {
                    verify.set(id, verdict);
                }

                decided.push({ item: id, writer });
            }

            for (const [writer, group] of groupByWriter(decided)) {
                // eslint-disable-next-line no-await-in-loop -- at most two groups, base before raw (see `groupByWriter`)
                await deleteGroup(writer, table, group, verify, cascadeVerdict(options?.verifyCascade));
            }

            return { deleted: ids.length };
        },

        async deleteWhere(tableName, where, options) {
            // Where-based delete: resolve matching rows through the RLS-filtered
            // reader so hidden rows are excluded, then gate each id like a single
            // delete. The read + writes share the mutation-span (if any).
            const { baseWhere } = readBase(tableName);
            // Validated before the read, so a bad limit never reaches it.
            const cap = resolveBatchCap(options?.limit, "deleteWhere", batchLimitError);
            // `cap + 1` rows is enough to see an over-cap match without reading it all; an `Infinity` cap reads every match.
            const resolved = await route(tableName).findMany(tableName, {
                baseWhere: mergeBaseWhere(where, baseWhere),
                ...(Number.isFinite(cap) ? { limit: cap + 1 } : {}),
                relationBaseWhere: relationReadFilter,
            });
            const ids = resolved.page.map((row) => String(row["_id"]));

            assertWithinBatchCap(ids.length, cap, "deleteWhere", batchLimitError);

            return { deleted: await deleteReadRows(tableName, resolved.page, undefined, where) };
        },

        async findFirst(tableName, args) {
            const { baseWhere } = readBase(tableName);

            return route(tableName).findFirst(tableName, {
                ...args,
                baseWhere: mergeBaseWhere(args?.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(args?.relationBaseWhere),
            });
        },

        async findFirstOrThrow(tableName, args) {
            const { baseWhere } = readBase(tableName);

            return route(tableName).findFirstOrThrow(tableName, {
                ...args,
                baseWhere: mergeBaseWhere(args?.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(args?.relationBaseWhere),
            });
        },

        // Describes the read the caller would get, so the policy scope is merged exactly as `findMany` does.
        async explain(tableName, args) {
            const { baseWhere } = readBase(tableName);
            const target = route(tableName);

            return target.explain(tableName, {
                ...args,
                baseWhere: mergeBaseWhere(args?.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(args?.relationBaseWhere),
            });
        },

        async findMany(tableName, args) {
            const { baseWhere } = readBase(tableName);

            return route(tableName).findMany(tableName, {
                ...args,
                baseWhere: mergeBaseWhere(args?.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(args?.relationBaseWhere),
            });
        },

        async get(table, id) {
            // Step 1 — **membership + raw fetch in one pass**. `locateRow`
            // returns the raw row (so an absent row is `null` and a row in no
            // policy-gated table falls through unrestricted) plus the owning
            // policy-gated `tableName` when one exists. The bound table pins the
            // lookup so a foreign id can't read another table's row.
            const located = await locateRow(table, id);

            if (!located.row) {
                // eslint-disable-next-line unicorn/no-null -- RlsDatabase.get structurally mirrors @lunora/do's writer, which returns `null` for an absent row
                return null;
            }

            // Row exists but isn't in any policy-gated table. Defer to the
            // GUARDED `base.get` so a protected, policy-less table is denied
            // (secure-by-default) and a `.public()` one returns the row.
            // `locateRow` read through `raw`, so it can't itself be trusted to
            // return a protected row to the caller. For a non-guarded schema
            // `base === raw`, so this is the plain unrestricted read.
            if (located.tableName === undefined) {
                return base.get(table, id);
            }

            const { baseWhere, restricts } = readBase(located.tableName);

            // The owning table participates in the bundle but has NO active read
            // policy (e.g. it only carries a write/insert policy). `located.row` was
            // read through the UNGUARDED `raw` writer, so returning it here would
            // bypass the secure-by-default guard and leak every row of a protected
            // table. Defer to the GUARDED `base.get` instead: a protected table
            // fails closed under `.rls("required")` and a `.public()` one returns
            // the row. Mirrors the `route`/`guardWriter` fail-closed parity.
            if (!restricts) {
                return base.get(table, id);
            }

            // The owning table participates in RLS and the read policy grants
            // unconditionally (`true` predicate → no `baseWhere`) → return the row.
            if (!baseWhere) {
                return located.row;
            }

            // Step 2 — **policy check**: re-fetch WITH `baseWhere` only on the
            // owning table, through the UNGUARDED `raw` writer (a policy table —
            // the guard would deny it). `null` here is the policy verdict
            // ("denied"), NOT a fall-through to the unguarded row — that
            // distinction is what stops a hidden row from leaking.
            const allowed = await raw.findFirst(located.tableName, {
                baseWhere,
                limit: 1,
                relationBaseWhere: relationFilterFor(undefined),
                where: { _id: id },
            });

            // eslint-disable-next-line unicorn/no-null -- null is the deliberate "denied" verdict surfaced by get(), mirroring @lunora/do
            return allowed?.["_id"] === id ? allowed : null;
        },

        // Same locate + readBase shape as `get` above, but returns the seam's
        // `{ row, tableName }` pair rather than a bare row — this is the fast
        // path `locateRow` itself probes via `raw.lookupById`, so the wrapped
        // writer must apply the identical policy check before handing a row
        // back, not just pass the raw seam through (copying `base`'s entry would
        // otherwise expose `base.lookupById` unfiltered by any read policy).
        async lookupById(id, expectedTable) {
            const located = expectedTable === undefined ? await locateRowAnyTable(id) : await locateRow(expectedTable, id);

            if (!located.row) {
                // eslint-disable-next-line unicorn/no-null -- mirrors get()'s absent-row null
                return null;
            }

            // Row exists but isn't in any policy-gated table, or the owning
            // table has no active read policy: defer to the GUARDED
            // `base.lookupById` (secure-by-default for a protected table,
            // pass-through for `.public()`), exactly like `get` defers to
            // `base.get` in the same two cases.
            if (located.tableName === undefined || !readBase(located.tableName).restricts) {
                // eslint-disable-next-line unicorn/no-null -- mirrors the seam's own `null`-for-absent contract
                return (await base.lookupById?.(id, expectedTable)) ?? null;
            }

            const { baseWhere } = readBase(located.tableName);

            // Read policy grants unconditionally (`true` predicate, no baseWhere).
            if (!baseWhere) {
                return { row: located.row, tableName: located.tableName };
            }

            // Policy check: re-fetch WITH baseWhere on the owning table, through
            // the UNGUARDED `raw` writer (a policy table — the guard would deny
            // it). `null` here is the policy verdict ("denied"), not a fall
            // through to the unguarded row.
            const allowed = await raw.findFirst(located.tableName, {
                baseWhere,
                limit: 1,
                relationBaseWhere: relationFilterFor(undefined),
                where: { _id: id },
            });

            // eslint-disable-next-line unicorn/no-null -- null is the deliberate "denied" verdict, mirroring get()
            return allowed?.["_id"] === id ? { row: allowed, tableName: located.tableName } : null;
        },

        // `options` (a caller-pinned `clientId`) is forwarded on both branches: a
        // caller that keys a row deterministically relies on the primary key
        // refusing a duplicate, and a dropped option silently mints a fresh id.
        async insert(tableName, document, options) {
            if (policyTables.has(tableName)) {
                if (!allowsWrite(tableName, "insert", document)) {
                    throw new LunoraError("FORBIDDEN", `insert on "${tableName}" denied by policy`);
                }

                await assertInsertParentsReadable(tableName, document, options);

                // Policy table, insert authorized: write through the UNGUARDED
                // `raw` writer (the guard would deny this protected table). The store
                // fills defaults after this check, so it takes the verdict again on the
                // row it writes.
                return raw.insert(tableName, document, { ...options, verify: insertVerdict(tableName, options?.verify) });
            }

            // Non-policy table → GUARDED `base` enforces secure-by-default: a
            // protected, policy-less table is denied; a `.public()` one passes.
            await assertInsertParentsReadable(tableName, document, options);

            return base.insert(tableName, document, options);
        },

        async insertMany(tableName, documents, options) {
            // Enforced up-front for parity with deleteMany/patchMany (and so the
            // cap survives if this path is ever refactored away from delegating to
            // the writer's own batch method, which re-checks it today).
            assertBatchLimit(documents.length, options?.limit, "insertMany");

            if (policyTables.has(tableName)) {
                // Evaluate the insert policy against each candidate row, then
                // delegate the whole batch to the UNGUARDED `raw` writer (whose
                // batch method re-checks the payload cap). A single denial throws;
                // in a mutation the DO's BEGIN/COMMIT span rolls the whole batch
                // back, in an action (no span) prior inserts persist.
                for (const document of documents) {
                    if (!allowsWrite(tableName, "insert", document)) {
                        throw new LunoraError("FORBIDDEN", `insert on "${tableName}" denied by policy`);
                    }
                }

                await assertParentsReadable(
                    tableName,
                    documents.map((document) => {
                        return { document };
                    }),
                );

                return raw.insertMany(tableName, documents, { ...options, verify: insertVerdict(tableName, options?.verify) });
            }

            // Non-policy table → GUARDED `base` enforces secure-by-default.
            await assertParentsReadable(
                tableName,
                documents.map((document) => {
                    return { document };
                }),
            );

            return base.insertMany(tableName, documents, options);
        },

        async insertManyUnsafe(tableName, documents, options) {
            assertBatchLimit(documents.length, options?.limit, "insertManyUnsafe");

            const entries = documents.map((document) => {
                return { document };
            });
            // Without `allowExplicitId` the store mints every id, so a supplied `_id` names no row of this batch.
            const batchIds = new Set(options?.allowExplicitId === true ? documents.map((document) => document["_id"]) : []);

            if (policyTables.has(tableName)) {
                // "Unsafe" skips per-row validators/triggers at the writer, NOT the
                // insert policy: each candidate row is still authorized here before
                // the batch routes to the UNGUARDED `raw` writer. (Overriding this is
                // mandatory — copying `base`'s entry would otherwise expose the guard's
                // version, which checks only the table, skipping the row policy.)
                for (const document of documents) {
                    if (!allowsWrite(tableName, "insert", document)) {
                        throw new LunoraError("FORBIDDEN", `insert on "${tableName}" denied by policy`);
                    }
                }

                await assertUncheckedParentsReadable(tableName, entries, batchIds);

                return raw.insertManyUnsafe(tableName, documents, { ...options, verify: insertVerdict(tableName, options?.verify) });
            }

            // Non-policy table → GUARDED `base` enforces secure-by-default.
            await assertUncheckedParentsReadable(tableName, entries, batchIds);

            return base.insertManyUnsafe(tableName, documents, options);
        },

        patch: (table, id, patch, options) =>
            gatePatchById(table, id, patch, (writer, verify) =>
                writer.patch(table, id, patch, { ...options, verify: bothVerify(options?.verify, verify.verify) }),
            ),

        // The update gate with no write behind it: an empty patch leaves the post-image equal to the row as it
        // stands, so only the policy is evaluated. A relation-only patch runs this on its parent row, which it never
        // writes. Overridden for the same reason as `patch`: copying `base`'s entry would expose the guard's table-only check.
        assertPatchAllowed: (table, id) => gatePatchById(table, id, {}, () => Promise.resolve()),

        // The update gate of a single patch, against the row as it stands, with the
        // patch's post-image as WITH CHECK. Overriding is mandatory: copying
        // `base`'s entry would otherwise expose the guard's version, which checks
        // only the table, and a policy-denied row could be written through it. The returned
        // row is a read, so it is handed back only when this caller's `get` would
        // return it: update rights do not imply read rights.
        async patchIf(tableName, id, args) {
            const result = await gatePatchById(tableName, id, args.patch, async (writer, options) => {
                if (writer.patchIf === undefined) {
                    throw new LunoraError("INTERNAL", `ctx.db.patchIf on "${tableName}" is unsupported: this writer has no conditional write`);
                }

                // `applied` answers the caller's `where` against the stored row, so on a row the read policy hides
                // it would confirm a guess about columns the caller cannot read. The update gate has already
                // passed here (its errors are unchanged); a hidden row with a `where` is answered as "not applied"
                // and nothing is written, the same as an absent id. An empty `where` asks nothing about the row.
                if (Object.keys(args.where).length > 0 && !(await isVisibleToReader(tableName, id))) {
                    // eslint-disable-next-line unicorn/no-null -- `doc` is `Record | null`; a hidden row reads as absent
                    return { applied: false, doc: null };
                }

                return writer.patchIf(tableName, id, { ...args, verify: bothVerify(args.verify, options.verify) });
            });

            if (result.doc === null) {
                return result;
            }

            // Under `.rls("required")` a table with no read policy makes the guarded read throw,
            // after the write has committed. The caller cannot read that row, so it is not visible.
            const visible = await isVisibleToReader(tableName, id);

            if (visible) {
                return result;
            }

            // eslint-disable-next-line unicorn/no-null -- `doc` is `Record | null`; the read policy hides this row from the caller
            return { ...result, doc: null };
        },

        async patchMany(table, patches, options) {
            assertBatchLimit(patches.length, options?.limit, "patchMany");

            // Every row passes the update gate (WITH-CHECK post-image, as a single patch) before any is
            // written, so a denial throws the first denied id's FORBIDDEN with nothing written, in an action
            // too. The batch adds no read-then-write window a single patch does not have (see `decideById`'s
            // TOCTOU note). `table` scopes each id.
            const decided: { item: { id: string; options?: PatchWriteOptions; patch: Record<string, unknown> }; writer: RlsDatabase }[] = [];
            const occurrences = new Map<string, number>();

            for (const { id } of patches) {
                occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
            }

            // A repeated id's patches are written one at a time after the batch, each gated on the row the one before
            // it left. `refuseDeniedRepeats` judges them up front on that same simulated row, so a denial throws
            // before any write.
            const repeated = patches.filter((entry) => (occurrences.get(entry.id) ?? 0) > 1);

            const singles = patches.filter((candidate) => (occurrences.get(candidate.id) ?? 0) === 1);
            const located = await locateRowsOf(
                table,
                patches.map((entry) => entry.id),
            );

            for (const entry of singles) {
                // eslint-disable-next-line no-await-in-loop -- each await settles on the row read above, with no I/O, so the first denied id is the one reported
                const { options: writeOptions, writer } = await decidePatchById(table, entry.id, entry.patch, located.get(entry.id));
                // The policy's verdict rides on the entry, for the store to take again on the row it reads; a
                // caller's own (an outer `rls()` step's) has to pass too, as on a single `patch`.
                const verify = bothVerify(entry.options?.verify, writeOptions.verify);

                decided.push({
                    item:
                        verify === undefined
                            ? { id: entry.id, patch: entry.patch }
                            : { id: entry.id, options: { ...entry.options, verify }, patch: entry.patch },
                    writer,
                });
            }

            refuseDeniedRepeats(table, repeated, located);

            for (const [writer, group] of groupByWriter(decided)) {
                // As for `deleteMany`: a structural writer may omit its batch patch despite the type.
                if (typeof writer.patchMany === "function") {
                    // eslint-disable-next-line no-await-in-loop -- at most two groups, base before raw (see `groupByWriter`)
                    await writer.patchMany(table, group, { limit: Number.POSITIVE_INFINITY });
                } else {
                    for (const entry of group) {
                        // eslint-disable-next-line no-await-in-loop -- sequential, mirrors looped single patches
                        await writer.patch(table, entry.id, entry.patch, entry.options);
                    }
                }
            }

            for (const entry of repeated) {
                // eslint-disable-next-line no-await-in-loop -- in input order: each repeat is gated on the row the one before it left
                await gatePatchById(table, entry.id, entry.patch, async (writer, writeOptions) =>
                    writer.patch(table, entry.id, entry.patch, { ...entry.options, verify: bothVerify(entry.options?.verify, writeOptions.verify) }),
                );
            }

            return { patched: patches.length };
        },

        async patchWhere(tableName, args, options) {
            // Where-based patch: resolve matching rows through the RLS-filtered
            // reader so hidden rows are excluded, then gate each id like a single
            // patch. The read + writes share the mutation-span (if any).
            const { baseWhere } = readBase(tableName);
            const marker = base.softDeleteFields?.get(tableName);

            // Refused here as well as in the store: a `where` that matches nothing never reaches it.
            assertNoMarkerWrite(marker === undefined ? undefined : { softDeleteMode: { field: marker } }, tableName, "patchWhere", args.patch);

            // Validated before the read, so a bad limit never reaches it.
            const cap = resolveBatchCap(options?.limit, "patchWhere", batchLimitError);
            // `cap + 1` rows is enough to see an over-cap match without reading it all; an `Infinity` cap reads every match.
            const resolved = await route(tableName).findMany(tableName, {
                baseWhere: mergeBaseWhere(args.where, baseWhere),
                ...(Number.isFinite(cap) ? { limit: cap + 1 } : {}),
                relationBaseWhere: relationReadFilter,
            });
            const patches = resolved.page.map((row) => {
                return { id: String(row["_id"]), patch: args.patch };
            });

            assertWithinBatchCap(patches.length, cap, "patchWhere", batchLimitError);

            return wrapped.patchMany(tableName, patches, options);
        },

        query(tableName) {
            const { baseWhere } = readBase(tableName);
            const reader = route(tableName).query(tableName);

            if (!baseWhere) {
                return reader;
            }

            // A row check cannot resolve a relation, so a negated one (a forbid naming related rows)
            // would hide every row; refused instead, as write policies refuse relation predicates.
            if (negatesRelationPredicate(baseWhere)) {
                throw new LunoraError(
                    "RELATION_PREDICATE_UNSUPPORTED",
                    "a forbid (or NOT) over a relation predicate is not supported on query(); read with findMany / findFirst, which resolve it",
                );
            }

            // The policy is enforced by this predicate, on every reader and every
            // terminal. Tagging it with its `where` lets the shard reader and the
            // `.global()` search reader also AND that `where` into their SQL when
            // `isPushableWhere` proves SQL keeps exactly the same rows, so
            // `take` / `first` / `paginate` keep their LIMIT — the predicate still
            // runs over every row returned. Otherwise (a policy that cannot be
            // pushed, a masked reader) the plain predicate runs alone: the shard
            // reader then reads in LIMIT-ed batches, the search reader its whole
            // relevance window.
            // A grant compares exactly, as it always has; under a forbid's `NOT` only a proven row is kept, so
            // `NOT (name contains "admin")` hides "ADMIN" here as SQL's case-folding `contains` hides it.
            return reader.filter(whereFilter(baseWhere, (document) => keepsWhere(document, baseWhere)));
        },

        /**
         * The traversal, RE-BOUND rather than delegated — the same construction
         * `guardWriter` applies one layer down, for the same reason.
         *
         * Every other read here is handed a table name, so it can `route()` up
         * front. A traversal is not: it DISCOVERS its tables as it walks.
         * Delegating to `base.related` therefore sends every hop to whatever
         * writer that closure was built over — under `.rls("required")` the
         * GUARDED one, whose `guardTable` denies any non-`.public()` table
         * WHETHER OR NOT a policy covers it. So the walk runs HERE, over a reader
         * routed per hop:
         *
         * - `findMany` goes back through this wrapper's own `findMany`, so each
         * hop gets exactly the verdict a direct read of that table would: a
         * policy table is reachable through `raw` and AND-merged with its read
         * `baseWhere`, a `.public()` table passes through the guard, and a
         * protected table with no read policy is denied by it.
         * - `lookupById` resolves the START document's owning table through the
         * UNGUARDED `raw` — a table-name probe, not caller-visible data, exactly
         * as `locateRow` does for `get()`. The row itself is then read back
         * through the routed `findMany`, so a start row the policy hides reads as
         * absent rather than as a node whose neighbourhood is handed back.
         *
         * `relationBaseWhere` is deliberately NOT forwarded: the routed
         * `findMany` already AND-merges each table's read `baseWhere` per hop, so
         * passing the same predicate again would only duplicate it — and a
         * caller-supplied one has never been allowed to reach the walk.
         * `relationMask` IS forwarded, because an outer `mask()` step hands its
         * per-hop hook in through these options and nothing else applies it.
         *
         * Keyed on `relationEdges` rather than on `related`: the edge set is what
         * the walk needs, and the writer publishes the two together — so a writer
         * with neither (the `.global()` twin) republishes `related` as absent
         * exactly as before.
         */
        related:
            relationEdges === undefined
                ? undefined
                : async (start: RelatedStartLike, options?: RelatedArgs): Promise<RelatedPageLike> =>
                      findRelated(
                          // One cast, for one reason: `findRelated` is typed
                          // against `@lunora/shard-engine`'s `QueryArgs` /
                          // `WhereInput`, while this module reads its own
                          // structural mirrors of them (see `QueryArgs` above).
                          // The runtime objects are the same ones either way.
                          {
                              findMany: async (tableName: string, args?: QueryArgs) => wrapped.findMany(tableName, args),
                              // A start row the caller cannot read is answered as an id that resolves to no table, the
                              // same BAD_REQUEST an absent id gets; otherwise NOT_FOUND naming the table would tell
                              // a hidden row from an absent one.
                              lookupById: async (id: string) => {
                                  const located = await raw.lookupById?.(id);

                                  return located?.tableName !== undefined && !(await isVisibleToReader(located.tableName, id)) ? undefined : located;
                              },
                          } as unknown as Parameters<typeof findRelated>[0],
                          relationEdges,
                          start,
                          {
                              cursor: options?.cursor,
                              depth: options?.depth,
                              direction: options?.direction,
                              edges: options?.edges,
                              limit: options?.limit,
                              relationMask: options?.relationMask,
                          },
                      ),

        // Restore clears the soft-delete marker — a by-id un-delete, gated as an "update" (the policy that
        // governs patch). Only the store knows the restored row (the marker cleared, update hooks applied), so
        // it takes the post-image verdict there, as for replace.
        restore: async (table, id, options) => {
            const { owner, writer } = await decideById(table, id, "update");
            const perform = writer.restore ?? raw.restore;

            if (!perform) {
                throw new LunoraError("BAD_REQUEST", "restore is not supported by this writer");
            }

            // An outer `rls()` step (one a `mask()` separates from this one) hands its verdict in, and both have to pass.
            const policy: PatchVerifier | undefined = owner === undefined ? undefined : (previous, next) => allowsWrite(owner, "update", previous, next);
            const verify = bothVerify(options?.verify, policy);

            await perform(table, id, verify === undefined ? undefined : { verify });
        },

        replace: async (table, id, document, options) => {
            // The gate takes the verdict on the stored row only. The row a replace writes is the document plus what
            // the store fills in (a schema default, an update hook), which only the store knows: judged here, a policy
            // column the document leaves out and a default fills would be refused. The store takes the verdict on
            // that row instead.
            const { owner, row, writer } = await decideById(table, id, "update");
            const policy: PatchVerifier | undefined = owner === undefined ? undefined : (previous, next) => allowsWrite(owner, "update", previous, next);

            const assertReadable = options?.allowExplicitId === true ? assertUncheckedParentsReadable : assertParentsReadable;

            await assertReadable(table, [{ document, id, stored: row }]);
            await writer.replace(table, id, document, { ...options, verify: bothVerify(options?.verify, policy) });
        },

        // Analytical reads — plain methods (the writer always implements them;
        // see the required signatures on `DatabaseWriterLike`). `aggregate` /
        // `groupBy` are scoped to `where`, so the read `baseWhere` is AND-merged
        // and the reduction only sees policy-visible rows. `rank` / `rankPage`
        // are counts-of-partition that can't be safely narrowed, so they fail
        // closed under a read policy (see `assertUnrestrictedReadBase`).
        aggregate(tableName, options) {
            const { baseWhere } = readBase(tableName);

            return route(tableName).aggregate(tableName, {
                ...options,
                baseWhere: mergeBaseWhere(options.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(options.relationBaseWhere),
            });
        },

        groupBy(tableName, options) {
            const { baseWhere } = readBase(tableName);

            return route(tableName).groupBy(tableName, {
                ...options,
                baseWhere: mergeBaseWhere(options.baseWhere, baseWhere),
                relationBaseWhere: relationFilterFor(options.relationBaseWhere),
            });
        },

        rank(tableName, indexName, options) {
            assertUnrestrictedReadBase(tableName, "rank");

            return route(tableName).rank(tableName, indexName, options);
        },

        rankPage(tableName, indexName, options) {
            assertUnrestrictedReadBase(tableName, "rankPage");

            return route(tableName).rankPage(tableName, indexName, options);
        },

        wipeShard() {
            // Fails closed on purpose. `wipeShard` enumerates the schema's tables,
            // which this module deliberately cannot see (it matches the writer
            // structurally, not through `@lunora/do`), so it cannot gate the sweep
            // per row. And "erase everything I'm allowed to see" is not a meaningful
            // erasure contract — a read policy hiding rows would silently leave them
            // behind, which is precisely the guarantee the caller wanted.
            //
            // Account deletion is a privileged operation: run it from an
            // `internalMutation` (no RLS middleware), or erase the specific tables
            // with `ctx.db.deleteAll(table)`, which IS gated per row.
            throw new LunoraError(
                "FORBIDDEN",
                "ctx.db.wipeShard() is unavailable under rls(): a whole-shard erase can't be policy-gated per row, and erasing only policy-visible rows would silently leave data behind. Run it from an internalMutation, or use ctx.db.deleteAll(table) per table.",
                { status: 403 },
            );
        },

        // `rankBefore`/`rankPageRows` are the two optional methods (the D1/sql-store
        // twin omits both) — see `optionalWriterOverride`. `rankPageRows` fails
        // closed for the same reason `rankPage` does: its rows carry partition
        // rank keys that cannot be reduced under a row policy.
        ...optionalWriterOverride("rankBefore", baseRankBefore, (rankBefore) => (tableName: string, indexName: string, options: RankBeforeArgs) => {
            assertUnrestrictedReadBase(tableName, "rankBefore");

            // Route to the policy/non-policy writer; both carry `rankBefore` when `base` does (the guard spreads `raw`).
            const target = route(tableName);

            return (target.rankBefore ?? rankBefore)(tableName, indexName, options);
        }),
        ...optionalWriterOverride("rankPageRows", baseRankPageRows, (rankPageRows) => (tableName: string, indexName: string, options?: RankPageArgs) => {
            assertUnrestrictedReadBase(tableName, "rankPageRows");

            // Route to the policy/non-policy writer; both carry `rankPageRows` when `base` does (the guard spreads `raw`).
            const target = route(tableName);

            return (target.rankPageRows ?? rankPageRows)(tableName, indexName, options);
        }),
    } as RlsDatabase;

    // SECURITY: the generated runtime glues a per-table facade
    // (`ctx.db.messages.findMany(...)`, codegen's `bindTableFacade`) onto
    // `ctx.db`, bound to the UNWRAPPED writer. Copied as they stand, those
    // raw-bound accessors would let a policy table's facade read around RLS (and
    // around the `count`/rank fail-closed guards), so `copyDatabaseEntries`
    // re-binds them to route through the wrapped writer, using the SAME
    // `bindTableFacade` codegen emits so the two can't drift.
    //
    // EVERY facade entry is re-bound, not just the policy tables'.
    //
    // A non-policy table needs no RLS of its OWN, but every wrapped read threads
    // `relationBaseWhere` — which is what applies a policy to `with`-hydrated
    // CHILDREN. Left on its raw binding, `ctx.db.<nonPolicyTable>.findMany({
    // with: { <policyTable>: true } })` reached the unwrapped writer with no
    // relation filter and returned child rows the policy exists to hide. The
    // flat `ctx.db.findMany("<nonPolicyTable>", …)` form was guarded the whole
    // time, so only the idiomatic form leaked.
    //
    // The old exemption was justified on the grounds that a `.global()` table's
    // entry is bound to the D1 `globalDb` writer and re-binding it would query
    // the wrong backend. That premise is false: `packages/codegen/src/emit/shard.ts`
    // binds every table's facade through the one shard ctx-db, `.global()`
    // included, precisely because `createShardCtxDb` routes global ops to D1
    // internally and stamps the subscription hooks — binding a global facade
    // straight to `globalDb` would skip both. There is no wrong backend here.
    //
    // Gated on there being any policy at all, so an `rls([])` chain still leaves
    // the runtime's own bindings untouched.
    copyDatabaseEntries(wrapped, base, policyTables.size > 0);

    // Publish the chain so a following `.use(rls(...))` extends it rather than
    // replacing it. Non-enumerable: the next wrapper republishes this one through
    // `copyDatabaseEntries`, which leaves non-enumerable keys behind, and a chain
    // that rode along would attach a stale request's policies to a writer that is
    // not this one.
    Object.defineProperty(wrapped, RLS_CHAIN_SYMBOL, {
        configurable: true,
        enumerable: false,
        value: { base, raw, steps } satisfies RlsChain,
        writable: false,
    });

    return wrapped;
};

/** Normalize a permission (object or bare name) to its name. */
const permissionName = (permission: Permission | string): string => (typeof permission === "string" ? permission : permission.name);

/**
 * Build a `roleName → granted-permission-names` index from the registered
 * roles, so a request's `auth.roles` resolves to its permissions with one Set
 * per role. An unregistered role contributes nothing — `can(...)` fails closed
 * for roles the author never declared a grant for.
 */
const indexRolePermissions = (roles: ReadonlyArray<Role> | undefined): Map<string, ReadonlySet<string>> => {
    const map = new Map<string, ReadonlySet<string>>();

    for (const role of roles ?? []) {
        map.set(role.name, new Set((role.permissions ?? []).map((permission) => permissionName(permission))));
    }

    return map;
};

/**
 * Build the `can(...)` lookup for a request: union the permissions granted by
 * every role the request carries, once per protected procedure, so `can(...)`
 * inside policies is a Set lookup.
 */
const resolveCan = (
    roles: ReadonlyArray<string>,
    rolePermissions: ReadonlyMap<string, ReadonlySet<string>>,
): ((permission: Permission | string) => boolean) => {
    const granted = new Set<string>();

    for (const roleName of roles) {
        for (const name of rolePermissions.get(roleName) ?? []) {
            granted.add(name);
        }
    }

    return (permission) => granted.has(permissionName(permission));
};

/**
 * The identity claim that carries a request's role labels.
 *
 * Roles have exactly ONE source: the `roles` claim on the identity that
 * `WorkerOptions.resolveIdentity` returned (`@lunora/runtime`'s
 * `ResolvedIdentity` forwards every non-`userId` key verbatim, and
 * `defineIdentity(...)` validates them at the worker's trust boundary before
 * they become `ctx.auth`). There is no second, context-level `roles` field to
 * disagree with it — see {@link AuthLike}.
 */

/**
 * The identity claims that carry role labels, in precedence order.
 *
 * Both, not just `roles`. `@lunora/auth` mirrors better-auth's `admin()` plugin,
 * which stores a multi-role value comma-joined in a SINGULAR `role` column
 * (`serializeRole`) — so an app forwarding its user record verbatim produces a
 * `role` claim and no `roles` claim at all. Reading only the plural name meant
 * the framework's own auth stack resolved to no roles, which is the shape of
 * "documented feature nothing can reach".
 */
const IDENTITY_ROLES_CLAIMS = ["roles", "role"] as const;

/**
 * Read the request's role labels off the resolved identity claims.
 *
 * Reads {@link IDENTITY_ROLES_CLAIMS}, accepting the two shapes a resolver
 * realistically produces: a string array, or a comma-separated string (the form
 * better-auth's `admin()` plugin stores a multi-role value in — see
 * `serializeRole` in `@lunora/auth`). Anything else — including an absent claim
 * — is no roles, so `auth.can(...)` fails closed.
 *
 * SECURITY: this trusts the identity a resolver returns. Under `composeResolvers`
 * that identity may have been minted by an adapter this app did not write, and
 * `defineIdentity` forwards undeclared claims verbatim — so a resolver must not
 * forward a `role`/`roles` field the END USER can edit (a profile column, say).
 * That is privilege escalation, and it is the same hazard
 * `@lunora/cloudflare-access` documents for the `groups` claim. Roles belong to
 * a field only an administrator can write.
 *
 * Shared by the request path ({@link resolvePolicyAuth}), the shape path
 * (`shape-read-base.ts`) and the test harness (`./testing`), so all three can
 * only ever express a role set the runtime can actually produce.
 */
const readIdentityRoles = (identity: Record<string, unknown> | null | undefined): ReadonlyArray<string> => {
    for (const name of IDENTITY_ROLES_CLAIMS) {
        const claim = identity?.[name];

        if (typeof claim === "string") {
            const roles = claim
                .split(",")
                .map((role) => role.trim())
                .filter((role) => role.length > 0);

            if (roles.length > 0) {
                return roles;
            }
        }

        if (Array.isArray(claim)) {
            const roles = claim.filter((role): role is string => typeof role === "string" && role.length > 0);

            if (roles.length > 0) {
                return roles;
            }
        }
    }

    return [];
};

/**
 * Resolve the request's `auth` view for a policy/mask/storage-rule context.
 * Identity is resolved once per protected procedure so policies can branch on
 * claims (`ctx.auth.identity.email` etc.) without each policy paying for its
 * own `getIdentity()` call; `null` covers both the anonymous case and the
 * no-resolver case (older auth states). `roles` is the UNION of the identity's
 * `roles` claim ({@link readIdentityRoles}) and any `ctx.auth.roles` an upstream
 * middleware contributed — see {@link AuthLike} for why both are needed. Shared
 * verbatim by the rls, mask and storage-rules middlewares so the three resolve
 * identity and grants identically.
 */
type PolicyAuth = PolicyContext["auth"] & { readonly identity: Record<string, unknown> | null };

/**
 * The synchronous half of {@link resolvePolicyAuth}: build the `auth` view from
 * identity claims that are already resolved. `explainAccess` calls it directly
 * so an explanation unions upstream roles exactly as a request does.
 */
const buildPolicyAuth = (identity: Record<string, unknown> | null, auth: AuthLike, rolePermissions: ReadonlyMap<string, ReadonlySet<string>>): PolicyAuth => {
    // Union, not either/or — see `AuthLike`. A Set dedups while preserving
    // first-seen order.
    const roles: ReadonlyArray<string> = [...new Set<string>([...readIdentityRoles(identity), ...(auth.roles ?? [])])];

    return {
        can: resolveCan(roles, rolePermissions),
        identity,
        roles,
        // eslint-disable-next-line unicorn/no-null -- the public auth contexts type userId as `null | string`
        userId: auth.userId ?? null,
    };
};

const resolvePolicyAuth = async (auth: AuthLike, rolePermissions: ReadonlyMap<string, ReadonlySet<string>>): Promise<PolicyAuth> =>
    // eslint-disable-next-line unicorn/no-null -- the public auth contexts carry `null` for the anonymous/no-resolver case
    buildPolicyAuth((await auth.getIdentity?.()) ?? null, auth, rolePermissions);

/**
 * SECURITY: a policy keyed on a table the schema does not declare applies to nothing. After a `.renamedFrom()` rename the
 * rows live under the new name, so a policy still written for the old one filters nothing, and unless the table declares
 * `.rls("required")` the renamed table is served unfiltered with no error anywhere. Refusing it turns that silence into a
 * failure whoever the caller is. `lunora codegen` runs the same comparison over the literal policies it can read; this is
 * the net for the ones it cannot (a list built elsewhere or imported).
 */
const assertPoliciesNameDeclaredTables = (perTable: ReadonlyMap<string, unknown>, schemaColumns: SchemaColumns): void => {
    for (const tableName of perTable.keys()) {
        if (!Object.hasOwn(schemaColumns, tableName)) {
            throw new LunoraError(
                "RLS_POLICY_UNKNOWN_TABLE",
                `rls() has a policy for table "${tableName}", which the schema does not declare, so the policy applies to nothing and a table it was meant to protect would be served without it. If the table was renamed (\`.renamedFrom()\`), key the policy on its new name.`,
            );
        }
    }
};

/**
 * Procedure-builder middleware. Apply per-request via `.use(rls(policies))`.
 * Closes over the policy list at builder-construction time; resolves the
 * effective decision per call against the live ctx.
 *
 * IMPORTANT: a policy MUST be in scope only for procedures whose builder
 * chain includes this middleware — opt-in, never global. This is the
 * `PLAN2 §3.2` invariant.
 */
const rls = <Context extends RlsContextIn = RlsContextIn>(
    policies: ReadonlyArray<Policy<Context>>,
    options: RlsOptions = {},
): PolicyMiddleware<Omit<Context, "db">> => {
    // Erased once here (rather than at each use) so the per-request step can be
    // carried alongside steps declared by other `rls()` calls with their own
    // context types — the same erasure `tagRlsMiddleware` stores.
    const erased = policies as ReadonlyArray<Policy>;
    const perTable = indexByTable(erased);
    const rolePermissions = indexRolePermissions(options.roles);
    // The writer shares one map per schema, so one successful check covers every later request on it.
    const checkedAgainst = new WeakSet<object>();

    const middleware: PolicyMiddleware<Omit<Context, "db">> = async ({ ctx, next }) => {
        // The policies were typed against their own `Context`; the procedure
        // context is the runtime object they are evaluated with.
        const context = ctx as unknown as Context;
        const policyContext: PolicyContext<Context> = { auth: await resolvePolicyAuth(context.auth ?? {}, rolePermissions), ctx: context };

        // Under a `.rls("required")` schema `ctx.db` is the GUARDED writer;
        // recover the unwrapped one so the middleware can read/write the policy
        // tables it authorizes without tripping the guard. A non-guarded writer
        // doesn't carry the symbol, so `raw` falls back to `ctx.db` and the
        // wrapper behaves exactly as before (`base === raw`).
        //
        // When `ctx.db` is itself a wrapper an earlier `.use(rls(...))` built, its
        // chain supplies the ORIGINAL base/raw pair and the steps so far, and this
        // step is appended — policies compose instead of the later step routing
        // around the earlier one.
        const guarded = context.db;
        const chain = readChain(guarded);
        const base = chain?.base ?? guarded;
        const raw = chain?.raw ?? ((guarded as unknown as Record<PropertyKey, unknown>)[RLS_UNWRAP_SYMBOL] as RlsDatabase | undefined) ?? guarded;
        const { schemaColumns } = raw as { schemaColumns?: SchemaColumns };

        // A writer that publishes no schema (a hand-built test double) leaves the check off.
        if (schemaColumns !== undefined && !checkedAgainst.has(schemaColumns)) {
            assertPoliciesNameDeclaredTables(perTable, schemaColumns);
            checkedAgainst.add(schemaColumns);
        }

        const wrapped = wrapDatabase(base, raw, [...(chain?.steps ?? []), { context: policyContext, perTable }]);
        // `next({ ctx: extension })` expects an extension shape. We replace
        // `db` (carrying the re-bound per-table facade), and — when present —
        // `orm`: it's a sibling ctx field (codegen's `bindOrm`) bound to the
        // unwrapped writer, so leaving it untouched would let `ctx.orm.query`
        // and the orm write helpers bypass RLS. The cast routes them through
        // the middleware-extension channel without leaking RLS internals into
        // the builder's typed surface.
        const extension: Record<string, unknown> = { db: wrapped };
        const { orm } = context as { orm?: unknown };

        if (orm !== null && typeof orm === "object") {
            // `wrapped` carries the re-bound policy-table facade entries (plus
            // the originals for the rest), so rebuilding the orm over it routes
            // `ctx.orm.query`/writes through the same enforcement. Same shared
            // `bindOrm` codegen uses.
            extension.orm = bindOrm(wrapped as unknown as Record<string, FacadeEntry>);
        }

        // `ctx.vectors` is a sibling field too, and the write sync mirrors every row of a vectorized table into its
        // index, so a search would return the ids and metadata of rows `wrapped` hides. Re-bound to re-read each
        // match through it; the starting point is the vectors before the `.rls("required")` guard, because
        // `wrapped` refuses a protected table no policy covers by itself.
        const vectors = scopeVectors((context as { vectors?: unknown }).vectors, wrapped, { fromUnguarded: true });

        if (vectors !== undefined) {
            extension.vectors = vectors;
        }

        return next({ ctx: extension });
    };

    // Surface the policies + roles on the middleware so the procedure builder
    // can hoist them onto the registered function — the local-first shape path
    // composes a `defineShape` predicate with the table's read base-where from
    // these (see `shape-read-base.ts`). Cast to the erased `Policy<unknown>`
    // the tag stores; the closures are evaluated against a structurally-built
    // PolicyContext, exactly like this middleware does at request time.
    return tagRlsMiddleware(middleware, [{ policies: erased, roles: options.roles ?? [] }]);
};

export { rls };

export type { RlsContextIn, RlsDatabase };

/**
 * Internal policy-evaluation primitives, exported for the in-process RLS test
 * harness (`@lunora/server/rls/testing`) and the sibling mask/storage-rules
 * middlewares so they evaluate policies and resolve identity through the exact
 * same logic this middleware uses at request time — never a parallel
 * re-implementation that could drift. Not part of the package's public API; the
 * package root does not re-export them.
 * @internal
 */
export {
    buildPolicyAuth,
    computeReadBaseWhere,
    evaluateWrite,
    evaluateWritePolicy,
    forbidsFirst,
    indexRolePermissions,
    intersectBaseWheres,
    mergeBaseWhere,
    narrowsReads,
    readIdentityRoles,
    resolveCan,
    resolvePolicyAuth,
};
export type { AuthLike };

// `matchesWhere` moved to `./where-match` (the declared JS twin of the SQL
// compiler); re-exported here so the harness and the sibling middlewares keep a
// single import site for the primitives.
export { matchesWhere } from "./where-match";
