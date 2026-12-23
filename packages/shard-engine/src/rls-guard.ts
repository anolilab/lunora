/**
 * Secure-by-default write-path guard for `ctx.db`.
 *
 * When a schema is marked `defineSchema(...).rls("required")`, the generated
 * user-facing ctx wraps its writer with {@link guardWriter}. The guard denies
 * every read/write against a PROTECTED table (any table not marked `.public()`)
 * so a procedure that forgot `.use(rls(policies))` fails CLOSED — it can never
 * silently see or mutate a protected table through the unwrapped writer.
 *
 * The guard is transparent to the RLS middleware: it hangs the UNWRAPPED writer
 * off {@link RLS_UNWRAP_SYMBOL}, so `@lunora/server`'s `rls()` middleware
 * recovers the raw writer (via the same `Symbol.for` key — no cross-package
 * import) to evaluate policies and issue policy-filtered reads without tripping
 * the guard. Only procedures that NEVER engaged RLS keep talking to the guard.
 *
 * Admin / migration / studio writers (built from `createShardCtxDb` WITHOUT
 * `enforceRls`) are never guarded — they are trusted system paths.
 */
import { LunoraError } from "@lunora/errors";

import { isRelationPredicate } from "../../../shared/relation-operators";
import { normalizeCountArgument } from "./aggregate-sql";
import { findRelated } from "./relation-graph";
import type { DatabaseWriterLike, RelatedOptions, RelatedStart, RelationEdge } from "./schema-types";

/**
 * Well-known symbol the guard hangs the unwrapped writer off of. `Symbol.for`
 * (the cross-realm global registry) lets `@lunora/server`'s RLS middleware read
 * it WITHOUT importing this module — both sides reference the same registered
 * symbol by key, dodging a `server → do` dependency.
 *
 * The property is NON-ENUMERABLE, which is load-bearing: every consumer that
 * re-publishes the guarded writer does so with a spread, and an enumerable
 * escape hatch travels with it (see the `Object.defineProperty` call in
 * {@link guardWriter}).
 */
const RLS_UNWRAP_SYMBOL: symbol = Symbol.for("lunora.ctxdb.rls-unwrap");

/**
 * Well-known symbol the guard hangs its relation gate off of, keyed and hidden for
 * the reasons {@link RLS_UNWRAP_SYMBOL} gives. A policied parent read routes
 * around the guard to the unwrapped writer, so the relation children that read
 * loads never reach a gated method; the `rls()` middleware calls `gate` from
 * its relation read filter for every child table it has no read policy for, and
 * registers that filter through `trust` so the guard lets it stand in for its own.
 */
const RLS_RELATION_GATE_SYMBOL: symbol = Symbol.for("lunora.ctxdb.rls-relation-gate");

/**
 * Reads whose args can load relation children (`with`, `_count`) or filter by
 * them, all through the args' `relationBaseWhere`. `explain` is one: it compiles
 * the same predicate as `findMany`, and its `params` carry what a relation
 * predicate resolved to. `count` is gated separately because its argument may
 * be a bare `where` rather than an options bag.
 */
const RELATION_READ_METHODS: ReadonlySet<string> = new Set(["aggregate", "explain", "findFirst", "findFirstOrThrow", "findMany", "groupBy"]);

/**
 * Thrown when a raw (non-RLS) handler touches a protected table under a
 * `.rls("required")` schema. A `LunoraError` subclass (`code: "RLS_REQUIRED"`,
 * `status: 403`) recognised structurally across packages (via `isLunoraError`) —
 * which deliberately avoid a hard `@lunora/do` runtime dependency — without an
 * `instanceof` check. `table` is kept as an own property.
 */
class RlsRequiredError extends LunoraError {
    public readonly table: string;

    public constructor(table: string) {
        super(
            "RLS_REQUIRED",
            `ctx.db access to "${table}" is denied: the schema is marked .rls("required"), so this table is protected. ` +
                `Apply RLS with .use(rls(policies)) in the procedure, or mark the table .public() to opt it out.`,
            { name: "RlsRequiredError" },
        );
        this.table = table;
    }
}

/** Minimal schema projection the guard reads: the RLS mode + per-table opt-out and shard mode. */
interface GuardableSchema {
    readonly rlsMode?: "required";
    readonly tables: Record<
        string,
        {
            readonly isPublic?: boolean;
            readonly relationMap?: Record<string, { readonly table: string; readonly through?: { readonly table: string } }>;
            readonly shardMode?: { readonly kind?: string };
        }
    >;
}

/**
 * Resolve the owning table of a row id (so a generic `lookupById(id)` with no
 * pinned table can still be gated). May be sync (DO `locateRowById`) or async (D1
 * `resolveTableName`). `undefined` ⇒ the id resolves to no table this writer can
 * see (absent row, or another backend) — nothing to leak, so the op passes
 * through to the raw call (which yields `null` / routes on).
 *
 * Cost: with no `expectedTable` the resolver has to search every table the writer can see, so an id that matches
 * nothing pays for all of them. Pass the pinned table whenever the caller knows it.
 */
type TableOfId = (id: string, expectedTable?: string) => Promise<string | undefined> | string | undefined;

/**
 * Batched sibling of {@link TableOfId} for `deleteMany`/`patchMany`: resolve
 * the owning table of MANY ids in one call instead of one {@link TableOfId}
 * call per id. Optional — a caller (e.g. the D1/`.global()` twin) that has no
 * batch-probe primitive simply omits it, and {@link guardWriter}'s batch
 * methods fall back to the existing per-id loop unchanged. The returned map
 * carries only RESOLVED ids; an id absent from it is treated exactly like a
 * {@link TableOfId} `undefined` — unresolved, so it leaks nothing and passes
 * through.
 */

/**
 * Structural surface the guard wraps — method syntax (bivariant params) so the
 * concrete `DatabaseWriterLike` of either dialect satisfies it. The guard reads
 * only the table-targeting methods; everything else is copied through verbatim.
 */
interface GuardableWriter {
    aggregate: (tableName: string, options: unknown) => unknown;
    assertPatchAllowed?: (table: string, id: string) => unknown;
    count: (tableName: string, whereOrArgs?: unknown) => unknown;
    delete: (table: string, id: string, options?: { hard?: boolean; skipOnDelete?: boolean; verify?: unknown }) => unknown;
    deleteAll?: (tableName: string, options?: { chunkSize?: number; hard?: boolean }) => unknown;
    deleteMany: (table: string, ids: ReadonlyArray<string>, options?: { limit?: number; verify?: ReadonlyMap<string, unknown> }) => unknown;
    deleteWhere?: (tableName: string, where: Record<string, unknown>, options?: { limit?: number }) => unknown;
    findFirst: (tableName: string, args?: unknown) => unknown;
    findFirstOrThrow: (tableName: string, args?: unknown) => unknown;
    findMany: (tableName: string, args?: unknown) => unknown;
    get: (table: string, id: string) => unknown;
    groupBy: (tableName: string, options: unknown) => unknown;
    insert: (tableName: string, document: unknown, options?: unknown) => unknown;
    insertMany: (tableName: string, documents: ReadonlyArray<Record<string, unknown>>, options?: { limit?: number; skipDuplicates?: boolean }) => unknown;
    insertManyUnsafe: (
        tableName: string,
        documents: ReadonlyArray<Record<string, unknown>>,
        options?: { allowExplicitId?: boolean; limit?: number },
    ) => unknown;
    lookupById?: (id: string, expectedTable?: string) => Promise<null | { row: Record<string, unknown>; tableName: string }>;
    patch: (table: string, id: string, patch: unknown, options?: unknown) => unknown;
    patchMany: (
        table: string,
        patches: ReadonlyArray<{ id: string; options?: unknown; patch: Record<string, unknown> }>,
        options?: { limit?: number },
    ) => unknown;
    patchWhere?: (tableName: string, args: { patch: Record<string, unknown>; where: Record<string, unknown> }, options?: { limit?: number }) => unknown;
    query: (tableName: string) => unknown;
    rank: (tableName: string, indexName: string, options: unknown) => unknown;
    rankBefore?: (tableName: string, indexName: string, options: unknown) => unknown;
    rankPage: (tableName: string, indexName: string, options?: unknown) => unknown;
    rankPageRows?: (tableName: string, indexName: string, options?: unknown) => unknown;
    replace: (table: string, id: string, document: unknown, options?: { allowExplicitId?: boolean; verify?: unknown }) => unknown;
    restore?: (table: string, id: string, options?: { verify?: unknown }) => unknown;
    wipeShard?: (options?: { chunkSize?: number; exclude?: ReadonlyArray<string>; tables?: ReadonlyArray<string> }) => unknown;
}

/** The tables a `wipeShard` sweep actually reaches — `.global()` tables are excluded. */
const shardLocalTableNames = (schema: GuardableSchema): string[] =>
    Object.entries(schema.tables)
        .filter(([, table]) => table.shardMode?.kind !== "global")
        .map(([name]) => name);

/**
 * Gate a whole-shard sweep: every table the sweep would touch must pass `guardTable`.
 *
 * Under `.rls("required")` that means any non-`.public()` table in range denies the
 * whole call — a shard-wide erase from a procedure that never engaged RLS is precisely
 * what secure-by-default exists to stop. Hoisted out of {@link guardWriter} so its own
 * complexity stays within budget.
 */
const guardShardSweep = (
    tables: ReadonlyArray<string>,
    options: { exclude?: ReadonlyArray<string>; tables?: ReadonlyArray<string> } | undefined,
    guardTable: (tableName: string) => void,
): void => {
    const requested = options?.tables;
    const excluded = new Set(options?.exclude);

    for (const tableName of tables) {
        const inRange = (requested === undefined || requested.includes(tableName)) && !excluded.has(tableName);

        if (inRange) {
            guardTable(tableName);
        }
    }
};

/** How {@link guardWriter} gates one method of the real writer. */
type WriterGating =
    /** By-id lookup with no table argument: the owning table is resolved from the id, then gated (`guardById`). */
    | "id-gated"
    /** Table-name-first too, but overridden inline rather than by the uniform loop — its key must exist (as `undefined`) even when the base has no implementation. */
    | "inline-table-gated"
    /** First argument is the table name AND the one uniform loop below gates it. Says how the method is gated, not what its arguments look like — `inline-table-gated` methods also take the table first. */
    | "loop-gated"
    /** Re-bound over the GUARDED writer, so every table it reaches is gated by that writer's own methods rather than by anything here (`related`). */
    | "rebound"
    /** Whole-shard sweep: every table in range is gated (`guardShardSweep`). */
    | "sweep-gated"
    /** Deliberately NOT gated — see the reason on each entry. */
    | "ungated";

/**
 * How the guard treats EVERY method of the real `DatabaseWriterLike`.
 *
 * This is the exhaustiveness control: the key type is `keyof DatabaseWriterLike`,
 * so a method ADDED to the real writer fails to compile here until it is
 * classified, and a method removed fails too. Before this map, both the gated
 * list below and the unit test's fake writer were hand-maintained and nothing
 * compared them to the writer — `insertMany`/`insertManyUnsafe` were gated in
 * source but unreachable in the test, so deleting them from the list left the
 * suite green.
 *
 * `"ungated"` entries are an explicit allowlist WITH a reason, never an
 * omission: each one either touches no rows or is a pure string helper.
 */
const WRITER_METHOD_GATING = {
    aggregate: "loop-gated",
    /** Pure id formatter — composes a string from `(tableName, id)`, reads and writes nothing. */
    asId: "ungated",
    /** By-id, and the update gate a relation-only patch runs on its parent row. It writes nothing, so the guard only resolves the table. */
    assertPatchAllowed: "inline-table-gated",
    /** Metadata-only changelog probe: returns table NAMES and a cursor, never a document. */
    cdcChangedTables: "ungated",
    count: "loop-gated",
    delete: "inline-table-gated",
    deleteAll: "loop-gated",
    deleteMany: "inline-table-gated",
    deleteWhere: "inline-table-gated",
    /** Table-name-first, and it compiles a read of that table, so the loop's table gate covers it. */
    explain: "loop-gated",
    findFirst: "loop-gated",
    findFirstOrThrow: "loop-gated",
    findMany: "loop-gated",
    get: "inline-table-gated",
    groupBy: "loop-gated",
    insert: "loop-gated",
    insertMany: "loop-gated",
    insertManyUnsafe: "loop-gated",

    /** Runtime transaction state, not a row op: names no table and reaches no row. Read by the RLS chunked erase. */
    inTransaction: "ungated",

    /** Schema-derived metadata for the mask guard: names tables and columns, reaches no row. */
    indexFields: "ungated",

    /** Schema-derived metadata for the mask guard: the columns each table declares, no row. */
    schemaColumns: "ungated",
    lookupById: "id-gated",
    /** Pure id validator/parser — returns the id or `null`, reads no row. */
    normalizeId: "ungated",
    patch: "inline-table-gated",
    /** Table-name-first (`patchIf(table, id, …)`), so the loop's table gate covers it; the writer scopes the id to that table. */
    patchIf: "loop-gated",
    patchMany: "inline-table-gated",
    patchWhere: "inline-table-gated",
    query: "loop-gated",
    rank: "loop-gated",
    rankBefore: "loop-gated",
    rankPage: "loop-gated",
    rankPageRows: "loop-gated",

    /**
     * A traversal, so its table set is DISCOVERED as it walks rather than named
     * in an argument — gating `arguments[0]` would gate the start node and let
     * the hops out of it reach anything. Re-bound below over the guarded writer
     * instead, so every hop is a `findMany` this map already gates.
     */
    related: "rebound",

    /**
     * Schema-derived metadata, not a read: the edge set `related` walks. It
     * names tables but reaches no row, and the reads it drives are gated as
     * `related`'s own entry describes.
     */
    relationEdges: "ungated",

    /** Schema-derived metadata: names tables, reaches no row. */
    deleteRereadTables: "ungated",

    /** Schema-derived metadata: names tables and columns, reaches no row. */
    checkedForeignKeys: "ungated",

    /** Schema-derived metadata for the facade's nested relation writes: names tables and columns, reaches no row. */
    relationWrites: "ungated",

    /** Schema-derived metadata: names marker columns, reaches no row. */
    softDeleteFields: "ungated",

    /** Schema-derived metadata for the RLS update gate: names tables and columns, reaches no row. */
    unsetOnNullFields: "ungated",
    replace: "inline-table-gated",
    restore: "inline-table-gated",
    /** The system-table reader: reserved tables, not user tables, so the per-table policy model does not apply. */
    system: "ungated",
    wipeShard: "sweep-gated",
} as const satisfies Readonly<Record<keyof DatabaseWriterLike, WriterGating>>;

/**
 * Every method the uniform table-level loop below gates — DERIVED from
 * {@link WRITER_METHOD_GATING} so the two can never drift. Includes the optional
 * members (`deleteAll`, `rankBefore`, `rankPageRows`) — a base without them
 * simply isn't overridden, so they stay absent on the guarded writer exactly as
 * the `...raw` spread left them.
 *
 * Named for the GATING, not for the argument shape. `deleteWhere`/`patchWhere`
 * also take the table name first and are gated too, just inline rather than in
 * the loop — so a set called "table-first methods" that excluded them reads as
 * an arity fact and gets reused as one. (`@lunora/observability`'s
 * `database-telemetry.ts` keeps its own, genuinely arity-based set for span
 * naming; the two answer different questions and must not be shared.)
 */
const LOOP_GATED_METHODS: ReadonlyArray<keyof DatabaseWriterLike> = Object.entries(WRITER_METHOD_GATING)
    .filter(([, gating]) => gating === "loop-gated")
    .map(([name]) => name as keyof DatabaseWriterLike);

/** Every method gated by re-binding — DERIVED, for the reason {@link REBINDERS} gives. */
type ReboundMethod = {
    [K in keyof typeof WRITER_METHOD_GATING]: (typeof WRITER_METHOD_GATING)[K] extends "rebound" ? K : never;
}[keyof typeof WRITER_METHOD_GATING];

/** Builds the guarded replacement for one `"rebound"` method. */
type Rebinder = (guarded: Record<string, unknown>, relationEdges: ReadonlyArray<RelationEdge>) => (...args: never[]) => unknown;

/**
 * The replacement each `"rebound"` method gets, keyed by method name.
 *
 * `Record<ReboundMethod, Rebinder>` is the exhaustiveness control for this
 * gating mode, and it is the half that was missing. {@link LOOP_GATED_METHODS}
 * is derived from {@link WRITER_METHOD_GATING} so the two can never drift, but
 * `"rebound"` had no derived counterpart — the install was hard-coded for
 * `related` alone. A second `"rebound"` entry therefore compiled, fell out of
 * the loop-gated filter, got no rebinder, and arrived on the guarded writer
 * UNGATED through the `...raw` spread below: exactly the bypass that spread's
 * own comments warn about. Now a new `"rebound"` entry widens `ReboundMethod`
 * and fails to compile until it has a rebinder here.
 */
const REBINDERS: Readonly<Record<ReboundMethod, Rebinder>> = {
    /**
     * Re-bound, not delegated: `findRelated` holds no SQL, so running it over
     * `guarded` makes every hop a `findMany` / `lookupById` the uniform loop
     * already gates. Delegating to `base.related` instead would walk through the
     * writer's own unguarded closure.
     */
    related:
        (guarded, relationEdges) =>
        (...args: never[]) => {
            const [start, options] = args as unknown as [RelatedStart, RelatedOptions | undefined];

            return findRelated(guarded as unknown as Parameters<typeof findRelated>[0], relationEdges, start, options);
        },
};

/** The `"rebound"` method names, derived exactly as {@link LOOP_GATED_METHODS} is. */
const REBOUND_METHODS: ReadonlyArray<ReboundMethod> = Object.entries(WRITER_METHOD_GATING)
    .filter(([, gating]) => gating === "rebound")
    .map(([name]) => name as ReboundMethod);

/**
 * Install every `"rebound"` gate on an already-loop-gated `guarded`.
 *
 * A base without the method (the `.global()` twin has no `related`) is left
 * alone, so it stays absent on the guarded writer exactly as the `...raw` spread
 * left it — the same rule the loop-gated optional members follow.
 */
const installReboundMethods = (guarded: Record<string, unknown>, base: GuardableWriter, relationEdges: ReadonlyArray<RelationEdge>): void => {
    for (const name of REBOUND_METHODS) {
        if (typeof (base as unknown as Record<string, unknown>)[name] === "function") {
            // eslint-disable-next-line no-param-reassign -- the guarded writer is built by mutation, as above
            guarded[name] = REBINDERS[name](guarded, relationEdges);
        }
    }
};

/** The tables one relation node reads: its target, its join table, and whatever its inner filters reach. */
const relationNodeTargets = (schema: GuardableSchema, relation: { table: string; through?: { table: string } }, node: Record<string, unknown>): string[] => [
    ...(relation.through === undefined ? [] : [relation.through.table]),
    relation.table,
    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with relationTargetsOf
    ...Object.values(node).flatMap((inner) => relationTargetsOf(schema, relation.table, inner)),
];

/**
 * Every table a `where` on `tableName` reads through a relation predicate, by the engine's own test
 * for a relation node (every key an operator), through `AND`/`OR`/`NOT` and nested predicates.
 */
const relationTargetsOf = (schema: GuardableSchema, tableName: string, where: unknown): string[] => {
    if (where === null || typeof where !== "object") {
        return [];
    }

    return Object.entries(where).flatMap(([key, value]) => {
        if (key === "AND" || key === "OR" || key === "NOT") {
            return (Array.isArray(value) ? value : [value]).flatMap((branch) => relationTargetsOf(schema, tableName, branch));
        }

        const relation = schema.tables[tableName]?.relationMap?.[key];

        return relation !== undefined && isRelationPredicate(value) ? relationNodeTargets(schema, relation, value) : [];
    });
};

/**
 * Wrap `raw` in the secure-by-default guard. A no-op (returns `raw` untouched)
 * unless the schema is `.rls("required")` — so non-secure schemas pay nothing
 * and keep identical behavior. The returned writer is the SAME runtime shape as
 * `raw` (every non-gated method copied through) plus {@link RLS_UNWRAP_SYMBOL}
 * pointing back at `raw`.
 */
// The generic is intentionally UNCONSTRAINED (not `W extends GuardableWriter`):
// the concrete `DatabaseWriterLike` carries exact option types (e.g.
// `aggregate(options: AggregateOptions)`) that don't satisfy this module's loose
// `unknown`-typed surface under contravariant property checks. Constraining here
// would reject the real writer and erase its extra members (`normalizeId`, …)
// from the return type. Instead we keep `W` opaque — preserving the caller's
// concrete type through the return — and reach the guardable surface via a cast.
const guardWriter = <W>(raw: W, schema: GuardableSchema, tableOfId: TableOfId, relationEdges: ReadonlyArray<RelationEdge> = []): W => {
    if (schema.rlsMode !== "required") {
        return raw;
    }

    // Reach the guardable methods through the loose structural type; the runtime
    // object genuinely has them (it's the concrete writer).
    const base = raw as unknown as GuardableWriter;

    const isProtected = (tableName: string): boolean => {
        const definition = schema.tables[tableName];

        // Unknown tables aren't gated here — the writer raises its own clear
        // "unknown table" error downstream; only KNOWN, non-public tables are
        // protected.
        return definition !== undefined && definition.isPublic !== true;
    };

    const guardTable = (tableName: string): void => {
        if (isProtected(tableName)) {
            throw new RlsRequiredError(tableName);
        }
    };
    // `deleteWhere`/`patchWhere` resolve their `where` through the raw writer, which carries no
    // relation gate (only the `rls()` middleware's reads do, and it never calls these). A relation
    // predicate there reads the child to decide which rows to write, and the count it returns
    // tells the caller what matched, so every relation table it names is gated like a direct read.
    const guardRelationTargets = (tableName: string, where: unknown): void => {
        for (const target of relationTargetsOf(schema, tableName, where)) {
            guardTable(target);
        }
    };

    const guardById = async (id: string, expectedTable?: string): Promise<void> => {
        if (expectedTable !== undefined) {
            // The by-id facade (`ctx.db.<table>.get(id)`) pinned the owning
            // table — gate it directly, no probe needed.
            guardTable(expectedTable);

            return;
        }

        // Generic `lookupById(id)`: resolve the owning table so a
        // protected row can't be addressed by a bare id. An unresolved id leaks
        // nothing, so it passes through.
        const tableName = await tableOfId(id);

        if (tableName !== undefined) {
            guardTable(tableName);
        }
    };

    const guarded: Record<PropertyKey, unknown> = {
        ...(raw as Record<string, unknown>),
        delete: async (table: string, id: string, options?: { hard?: boolean; skipOnDelete?: boolean; verify?: unknown }) => {
            // The table is named by the caller, so it gates directly — no owner probe.
            guardTable(table);

            return await base.delete(table, id, options);
        },
        deleteMany: async (table: string, ids: ReadonlyArray<string>, options?: { limit?: number; verify?: ReadonlyMap<string, unknown> }) => {
            // The batch names its table, so it gates on that table like a single
            // delete; the payload cap is enforced by the delegated writer.
            guardTable(table);

            return await base.deleteMany(table, ids, options);
        },
        deleteWhere: base.deleteWhere
            ? async (tableName: string, where: Record<string, unknown>, options?: { limit?: number }) => {
                  // Where-based: gate the table, then delegate. Per-row policy
                  // checks happen in the RLS middleware layer above this guard.
                  guardTable(tableName);
                  guardRelationTargets(tableName, where);

                  return await base.deleteWhere?.(tableName, where, options);
              }
            : undefined,
        get: async (table: string, id: string) => {
            // The table is named by the caller, so it gates directly — no owner probe.
            guardTable(table);

            return await base.get(table, id);
        },
        lookupById: async (id: string, expectedTable?: string) => {
            // The spread would otherwise expose the raw lookup, letting a bare id
            // read any row in any table past the table-level secure-by-default check.
            await guardById(id, expectedTable);

            // eslint-disable-next-line unicorn/no-null -- mirrors the seam's own `null`-for-absent contract
            return base.lookupById?.(id, expectedTable) ?? null;
        },
        patch: async (table: string, id: string, patch: unknown, options?: unknown) => {
            guardTable(table);

            return await base.patch(table, id, patch, options);
        },
        patchMany: async (
            table: string,
            patches: ReadonlyArray<{ id: string; options?: unknown; patch: Record<string, unknown> }>,
            options?: { limit?: number },
        ) => {
            guardTable(table);

            return await base.patchMany(table, patches, options);
        },
        assertPatchAllowed: async (table: string, id: string) => {
            guardTable(table);

            return await base.assertPatchAllowed?.(table, id);
        },
        patchWhere: base.patchWhere
            ? async (tableName: string, args: { patch: Record<string, unknown>; where: Record<string, unknown> }, options?: { limit?: number }) => {
                  // Where-based: gate the table, then delegate. Per-row policy
                  // checks happen in the RLS middleware layer above this guard.
                  guardTable(tableName);
                  guardRelationTargets(tableName, args.where);

                  return await base.patchWhere?.(tableName, args, options);
              }
            : undefined,
        replace: async (table: string, id: string, document: unknown, options?: { allowExplicitId?: boolean; verify?: unknown }) => {
            guardTable(table);

            return await base.replace(table, id, document, options);
        },
        restore: async (table: string, id: string, options?: { verify?: unknown }) => {
            // Restore is a by-id write (clears the soft-delete marker); gate it
            // like patch so a protected, policy-less row can't be un-deleted
            // through the raw method the `...raw` spread would otherwise expose.
            guardTable(table);

            return await base.restore?.(table, id, options);
        },
    };

    // One uniform gate for every loop-gated method, `insertManyUnsafe`
    // and `deleteAll` included — "unsafe" skips validators/triggers, NOT the
    // guard, and the `...raw` spread must never expose a destructive raw
    // method unguarded. A batch (`insertMany`) needs only this one table-level
    // check: every row targets the same table, and the payload cap is enforced
    // by the delegated writer.
    const methods = base as unknown as Record<string, ((...args: unknown[]) => unknown) | undefined>;

    // The engine resolves a read's relation children against the unwrapped
    // writer, so gating the parent table alone would let a `.public()` parent
    // carry a protected child out. Only the `rls()` middleware's filter, which
    // gates through {@link RLS_RELATION_GATE_SYMBOL} itself, replaces that gate:
    // any other value in the args (a handler's own callback, a forwarded `null`)
    // could answer "no filter" for a protected child.
    const trustedFilters = new WeakSet<object>();

    const relationGate =
        (callerFilter: unknown) =>
        (tableName: string): unknown => {
            guardTable(tableName);

            return typeof callerFilter === "function" ? (callerFilter as (table: string) => unknown)(tableName) : undefined;
        };

    const withRelationGate = (rest: unknown[]): unknown[] => {
        const [args, ...more] = rest;

        // Only a `with` or a filter can name a relation; anything else passes through untouched.
        if (args === null || typeof args !== "object" || !("with" in args || "where" in args || "baseWhere" in args)) {
            return rest;
        }

        const { relationBaseWhere } = args as { relationBaseWhere?: unknown };

        if (typeof relationBaseWhere === "function" && trustedFilters.has(relationBaseWhere)) {
            return rest;
        }

        return [{ ...args, relationBaseWhere: relationGate(relationBaseWhere) }, ...more];
    };

    // Normalized the way the writer will read it, so a bare `where` becomes the
    // options bag that can carry the gate.
    const withCountRelationGate = (rest: unknown[]): unknown[] => {
        const [whereOrArgs, ...more] = rest;

        if (whereOrArgs === undefined) {
            return rest;
        }

        const countArgs = normalizeCountArgument(whereOrArgs as Parameters<typeof normalizeCountArgument>[0]);

        const { relationBaseWhere } = countArgs as { relationBaseWhere?: unknown };

        if (
            (typeof relationBaseWhere === "function" && trustedFilters.has(relationBaseWhere)) ||
            (countArgs.where === undefined && countArgs.baseWhere === undefined)
        ) {
            return rest;
        }

        return [{ ...countArgs, relationBaseWhere: relationGate(relationBaseWhere) }, ...more];
    };

    const gateRelationsFor = (name: string): ((rest: unknown[]) => unknown[]) | undefined => {
        if (name === "count") {
            return withCountRelationGate;
        }

        return RELATION_READ_METHODS.has(name) ? withRelationGate : undefined;
    };

    for (const name of LOOP_GATED_METHODS) {
        const method = methods[name];

        if (typeof method === "function") {
            const gateRelations = gateRelationsFor(name);

            guarded[name] = (tableName: string, ...rest: unknown[]) => {
                guardTable(tableName);

                return method.call(base, tableName, ...(gateRelations ? gateRelations(rest) : rest));
            };
        }
    }

    installReboundMethods(guarded, base, relationEdges);

    if (base.wipeShard) {
        const { wipeShard } = base;

        guarded["wipeShard"] = (options?: { chunkSize?: number; exclude?: ReadonlyArray<string>; tables?: ReadonlyArray<string> }) => {
            // Denied outright while any swept table is protected — erase from an
            // admin/system writer (built without `enforceRls`) instead.
            //
            // Only the tables `wipeShard` actually touches are gated. It skips
            // `.global()` tables by design (their rows live in D1, shared across
            // shards), so gating them here would let a protected global table block a
            // wipe whose real, shard-local targets are all `.public()`.
            guardShardSweep(shardLocalTableNames(schema), options, guardTable);

            return wipeShard.call(base, options);
        };
    }

    // NON-ENUMERABLE on purpose. `@lunora/server`'s `rls()` middleware builds its
    // wrapped writer with `{ ...ctx.db }`, and an enumerable escape hatch rides
    // that spread: the wrapper ended up re-publishing the UNGUARDED writer, so a
    // second `.use(rls(...))` step recovered it, wrapped that instead of the first
    // wrapper, and silently dropped step one's filter. Defined after the literal
    // rather than in it because an object literal's computed symbol key is always
    // enumerable. Direct property reads (the middleware's own lookup, the test
    // harness's `rawDatabase`) are unaffected.
    Object.defineProperty(guarded, RLS_UNWRAP_SYMBOL, { configurable: true, enumerable: false, value: raw, writable: false });
    Object.defineProperty(guarded, RLS_RELATION_GATE_SYMBOL, {
        configurable: true,
        enumerable: false,
        value: {
            gate: guardTable,
            trust: (filter: object): void => {
                trustedFilters.add(filter);
            },
        },
        writable: false,
    });

    return guarded as unknown as W;
};

export { guardWriter, LOOP_GATED_METHODS, RLS_UNWRAP_SYMBOL, RlsRequiredError, WRITER_METHOD_GATING };
