/**
 * Keeps `ctx.vectors` inside what `ctx.db` lets the procedure see.
 *
 * The write sync copies every row of a vectorized table (its id and the declared metadata columns) into the vector
 * index, and `ctx.vectors` is a sibling of `ctx.db` that `rls()`, `mask()` and the `.rls("required")` guard never
 * touch. Left alone, a similarity search hands back the ids and metadata of rows a read policy hides, the raw value of
 * a column the mask redacts, and rows of a protected table no policy covers.
 *
 * Two pieces close that, neither of which can be skipped by middleware order. {@link guardVectors}, applied where
 * `ctx.vectors` is built, refuses an index whose source table is protected under `.rls("required")` and tags the
 * object with the index→table map. {@link scopeVectors}, applied by `rls()` and `mask()` to the `ctx.db` they build,
 * re-reads each match through that db: a row it does not return is dropped, and metadata is taken from the row it did.
 */
import { LunoraError } from "@lunora/errors";

import { RlsRequiredError } from "./rls-guard";

/** Where an index's vectors come from: the table whose rows are synced into it. */
interface VectorSource {
    /** The embedded column of an inline `.vectorize(field)` index; a standalone index embeds a computed string. */
    readonly field?: string;
    readonly table: string;
}

interface VectorMatch {
    readonly id: string;
    readonly metadata?: Record<string, unknown>;
    readonly score: number;
}

interface VectorRecord {
    readonly id: string;
    readonly metadata?: Record<string, unknown>;
    readonly values: ReadonlyArray<number>;
}

/** The reading half of `ctx.vectors`; every other member passes through untouched. */
interface ScopableVectors {
    getByIds: (indexName: string, ids: ReadonlyArray<string>, namespace?: string) => Promise<ReadonlyArray<VectorRecord>>;
    query: (indexName: string, input: { filter?: Record<string, unknown> }) => Promise<{ count: number; matches: ReadonlyArray<VectorMatch> }>;
}

/** The slice of a schema {@link describeVectorSources} reads; a full `Schema` fits. */
interface VectorSourceSchema {
    readonly rlsMode?: "required";
    readonly tables: Readonly<
        Record<string, { readonly isPublic?: boolean; readonly vectorIndexes?: ReadonlyArray<{ readonly field: string; readonly name: string }> }>
    >;
    readonly vectorIndexes?: Readonly<Record<string, { readonly table: string }>>;
}

/** The db slice a scoped read goes through: the same `findMany` the procedure's own reads take. */
interface ScopeDatabase {
    findMany: (table: string, args?: Record<string, unknown>) => Promise<{ page: Record<string, unknown>[] }>;
}

interface VectorsScope {
    readonly sources: ReadonlyMap<string, VectorSource>;

    /** Set on the object {@link guardVectors} returns: the vectors as they were before the guard, for `rls()` to read through its own db. */
    readonly unguarded?: ScopableVectors;
}

interface ScopeOptions {
    /** `mask()`: the columns of a table it redacts. Where a table has any, metadata comes from the masked row, and a filter on one is refused. */
    readonly maskedColumns?: (table: string) => ReadonlySet<string>;
}

/**
 * Well-known key, `Symbol.for` like the guard's unwrap key, so `@lunora/server` reads it without importing this module.
 * Non-enumerable: a spread of `ctx.vectors` must not carry the unguarded vectors along.
 */
const VECTORS_SCOPE_SYMBOL: symbol = Symbol.for("lunora.ctxvectors.scope");

/** Ids per `findMany`: one batched read per chunk, never one per match. */
const REREAD_CHUNK = 100;

const describeVectorSources = (schema: VectorSourceSchema): ReadonlyMap<string, VectorSource> => {
    const sources = new Map<string, VectorSource>();

    for (const [table, definition] of Object.entries(schema.tables)) {
        for (const index of definition.vectorIndexes ?? []) {
            sources.set(index.name, { field: index.field, table });
        }
    }

    for (const [name, index] of Object.entries(schema.vectorIndexes ?? {})) {
        sources.set(name, { table: index.table });
    }

    return sources;
};

const hideScope = <Vectors extends object>(vectors: Vectors, scope: VectorsScope): Vectors => {
    Object.defineProperty(vectors, VECTORS_SCOPE_SYMBOL, { configurable: false, enumerable: false, value: scope, writable: false });

    return vectors;
};

/**
 * The `ctx.vectors` handed to a procedure. Under `.rls("required")` an index whose source table is protected is refused
 * with the error `ctx.db` gives, until `rls()` rebinds it over a db that enforces the policies. `enforce` mirrors the
 * writer's: a trusted dispatch (no caller identity) stays unguarded.
 */
const guardVectors = <Vectors extends ScopableVectors>(raw: Vectors, schema: VectorSourceSchema, enforce: boolean): Vectors => {
    const sources = describeVectorSources(schema);
    const refuse = (indexName: string): void => {
        const table = sources.get(indexName)?.table;

        if (enforce && schema.rlsMode === "required" && table !== undefined && schema.tables[table]?.isPublic !== true) {
            throw new RlsRequiredError(table);
        }
    };
    const guarded: Vectors = {
        ...raw,
        getByIds: async (indexName: string, ids: ReadonlyArray<string>, namespace?: string) => {
            refuse(indexName);

            return await raw.getByIds(indexName, ids, namespace);
        },
        query: async (indexName: string, input: { filter?: Record<string, unknown> }) => {
            refuse(indexName);

            return await raw.query(indexName, input);
        },
    };

    return hideScope(guarded, { sources, unguarded: raw });
};

const readScope = (vectors: unknown): VectorsScope | undefined => {
    if (vectors === null || typeof vectors !== "object") {
        return undefined;
    }

    return (vectors as Record<PropertyKey, VectorsScope | undefined>)[VECTORS_SCOPE_SYMBOL];
};

/** The rows `db` returns for `ids`, by id. A row it hides is absent. */
const readVisibleRows = async (db: ScopeDatabase, table: string, ids: ReadonlyArray<string>): Promise<Map<string, Record<string, unknown>>> => {
    const rows = new Map<string, Record<string, unknown>>();

    for (let start = 0; start < ids.length; start += REREAD_CHUNK) {
        const chunk = ids.slice(start, start + REREAD_CHUNK);
        // eslint-disable-next-line no-await-in-loop -- one batched read per chunk of 100 ids
        const { page } = await db.findMany(table, { limit: chunk.length, where: { _id: { in: chunk } } });

        for (const row of page) {
            rows.set(row._id as string, row);
        }
    }

    return rows;
};

/** The metadata a masked row shows: each key the vector stored, taken from the row; a key that is no column of it is dropped. */
const projectMetadata = (metadata: Record<string, unknown> | undefined, row: Record<string, unknown>): Record<string, unknown> | undefined => {
    if (metadata === undefined) {
        return undefined;
    }

    return Object.fromEntries(Object.keys(metadata).flatMap((key) => (Object.hasOwn(row, key) ? [[key, row[key]]] : [])));
};

/**
 * `vectors` re-bound to read through `db`. Returns `undefined` when `vectors` is not a guarded `ctx.vectors` (an app
 * with no vector index, or a hand-built ctx), so the caller leaves the field alone.
 *
 * `fromUnguarded`: `rls()` sets it to start from the vectors before the `.rls("required")` guard, because the db it passes
 * enforces the policies and refuses a table none covers; `mask()` keeps whatever the procedure holds, so a refusal
 * already in place stays.
 *
 * A search's `topK` applies before the policy does, so a page can return fewer matches than asked.
 */
const scopeVectors = (vectors: unknown, db: ScopeDatabase, options: ScopeOptions & { fromUnguarded?: boolean } = {}): ScopableVectors | undefined => {
    const scope = readScope(vectors);

    if (scope === undefined) {
        return undefined;
    }

    const inner = options.fromUnguarded === true ? (scope.unguarded ?? (vectors as ScopableVectors)) : (vectors as ScopableVectors);
    const { maskedColumns } = options;
    const masked = (source: VectorSource | undefined): ReadonlySet<string> =>
        source === undefined || maskedColumns === undefined ? new Set() : maskedColumns(source.table);

    const scoped: ScopableVectors = {
        ...(vectors as ScopableVectors),
        getByIds: async (indexName, ids, namespace) => {
            const records = await inner.getByIds(indexName, ids, namespace);
            const source = scope.sources.get(indexName);

            if (source === undefined) {
                // Not a table-backed index: nothing to re-read, and nothing the db rules could have covered.
                return records;
            }

            const rows = await readVisibleRows(
                db,
                source.table,
                records.map((record) => record.id),
            );
            const hidden = masked(source);
            const project = hidden.size > 0;
            const dropValues = hidden.size > 0 && (source.field === undefined || hidden.has(source.field));

            return records.flatMap((record) => {
                const row = rows.get(record.id);

                if (row === undefined) {
                    return [];
                }

                return [
                    {
                        ...record,
                        ...(project ? { metadata: projectMetadata(record.metadata, row) } : {}),
                        ...(dropValues ? { values: [] } : {}),
                    },
                ];
            });
        },
        query: async (indexName, input) => {
            const source = scope.sources.get(indexName);

            if (source !== undefined && input.filter !== undefined) {
                const refused = Object.keys(input.filter).find((key) => masked(source).has(key.split(".")[0] as string));

                if (refused !== undefined) {
                    throw new LunoraError(
                        "MASK_UNSUPPORTED",
                        `vectors.query() filters on "${refused}", a column mask() redacts on "${source.table}": a filter would answer which raw values match`,
                    );
                }
            }

            const result = await inner.query(indexName, input);

            if (source === undefined) {
                return result;
            }

            const rows = await readVisibleRows(
                db,
                source.table,
                result.matches.map((match) => match.id),
            );
            const project = masked(source).size > 0;
            const matches = result.matches.flatMap((match) => {
                const row = rows.get(match.id);

                if (row === undefined) {
                    return [];
                }

                return [project ? { ...match, metadata: projectMetadata(match.metadata, row) } : match];
            });

            return { count: result.count - (result.matches.length - matches.length), matches };
        },
    };

    // Hands the scope on, without `unguarded`: a second `rls()` / `mask()` stacks over this one instead of around it.
    return hideScope(scoped, { sources: scope.sources });
};

export { guardVectors, scopeVectors };
export type { ScopableVectors, VectorSourceSchema };
