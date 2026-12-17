/**
 * The pluggable vector-store seam.
 *
 * `defineRag` was written against Vectorize's semantics directly: its `topK`
 * ceilings, its 10 KiB per-vector metadata budget, and its 1536-dimension
 * limit were constants in the retrieval code. That made every RAG index a
 * Cloudflare index, and it is why `@lunora/platform-node` rates `vectorStore`
 * as `unsupported`.
 *
 * A store now declares its own limits and `defineRag` reads them, so a backend
 * without those constraints is not held to them: a pgvector index has no
 * dimension ceiling and no metadata budget, and should not inherit Vectorize's.
 *
 * The default is unchanged — a bound context with no `store` configured is
 * wrapped in {@link vectorizeStore}, which declares exactly the limits that
 * were previously hard-coded.
 * @experimental
 */
import type { RagVectorMatches, RagVectorQueryInput, RagVectorRecord, RagVectors, RagVectorUpsertInput } from "./types";

/**
 * What a store can hold and return. Every field is a hard limit `defineRag`
 * enforces locally, so a breach fails here — naming the store and the limit —
 * rather than at the backend with nothing saying why.
 */
interface RagVectorStoreCapabilities {
    /**
     * Whether `deleteByIds` honours its `operation` and `afterDelete` arguments:
     * the delete may be deferred with the operation's other writes and skipped if
     * one failed, and `afterDelete` runs when the delete does. Absent means the
     * store only implements `deleteByIds(ids, namespace)`, and `defineRag` removes
     * the chunk text itself, inline, after the delete.
     */
    deferredDelete?: boolean;

    /**
     * Ceiling on embedding dimensionality, or `false` for no limit.
     *
     * Vectorize stores at most 1536 at 32-bit precision, which rules out
     * `text-embedding-3-large` (3072) and Qwen3-Embedding (4096). A store with
     * no such limit declares `false` and those models just work.
     */
    maxDimensions: number | false;

    /**
     * Ceiling on a vector's id, in bytes, or `false` for no limit.
     *
     * Vectorize allows 64, and chunk ids are derived from the namespace and the
     * caller's source id — a bucket key like
     * `handbook/engineering/onboarding/day-one.md` under a uuid namespace is
     * already past it. Without this the upsert is rejected at the far side with
     * nothing naming the cause, the same failure {@link RagVectorStoreCapabilities.maxMetadataBytes}
     * exists to replace.
     */
    maxIdBytes: number | false;

    /**
     * Ceiling on the serialized metadata object per vector, in bytes, or
     * `false` for no limit. Covers the whole object — chunk text included when
     * no `textStore` moves it out.
     */
    maxMetadataBytes: number | false;

    /** Ceiling on `topK` when only indexed metadata is requested (text-store mode). */
    maxTopK: number;

    /** Ceiling on `topK` when the query asks for full metadata (the default mode). */
    maxTopKWithMetadata: number;
}

/**
 * The storage operations `defineRag` needs. Deliberately the same four
 * operations `RagVectors` already exposes — this is a capability-carrying
 * wrapper, not a new protocol, so adapting an existing implementation is a
 * one-liner.
 */
interface RagVectorStore {
    capabilities: RagVectorStoreCapabilities;

    /**
     * `afterDelete`, when given, must run once the delete has actually happened (a deferred store runs it with the delete).
     *
     * A store that leaves some ids alone resolves `{ skipped: ids }` and `defineRag`
     * reports them as `undeleted`. One that only queued the delete resolves
     * `{ deferred: true }`, and they are reported as `queued`. Any other value means every id was deleted.
     */
    deleteByIds: (ids: ReadonlyArray<string>, namespace?: string, operation?: object, afterDelete?: () => Promise<void>) => Promise<unknown>;
    getByIds: (ids: ReadonlyArray<string>, namespace?: string) => Promise<ReadonlyArray<RagVectorRecord>>;
    query: (input: RagVectorQueryInput) => Promise<RagVectorMatches>;
    /** `operation` is one `index()` call's token, passed to every write of that call. */
    upsert: (input: RagVectorUpsertInput, operation?: object) => Promise<unknown>;
    /** Batch write of at most 1000 inputs. Optional: without it `defineRag` writes per chunk via `upsert`. */
    upsertMany?: (inputs: ReadonlyArray<RagVectorUpsertInput>, operation?: object) => Promise<unknown>;
}

/**
 * Vectorize's documented limits.
 *
 * `maxTopKWithMetadata` is 50, matching Vectorize V2. **Legacy V1 indexes cap
 * at 20** and reject a larger `topK` remotely; a binding handle does not expose
 * its index version, so this cannot branch on it.
 */
const VECTORIZE_CAPABILITIES: RagVectorStoreCapabilities = {
    maxDimensions: 1536,
    maxIdBytes: 64,
    maxMetadataBytes: 10 * 1024,
    maxTopK: 100,
    maxTopKWithMetadata: 50,
};

/**
 * Wrap a `ctx.vectors` facade (or any {@link RagVectors}) as a store declaring
 * Vectorize's limits. This is the default when no `store` is configured, so the
 * behaviour of an existing `defineRag` is unchanged.
 * @experimental
 */
const vectorizeStore = (vectors: RagVectors, indexName: string): RagVectorStore => {
    return {
        ...(vectors.upsertMany
            ? {
                  upsertMany: (inputs: ReadonlyArray<RagVectorUpsertInput>, operation?: object) =>
                      vectors.upsertMany?.(indexName, inputs, operation) as Promise<unknown>,
              }
            : {}),
        capabilities: vectors.deferredDelete ? { ...VECTORIZE_CAPABILITIES, deferredDelete: true } : VECTORIZE_CAPABILITIES,
        deleteByIds: (ids, namespace, operation, afterDelete) => vectors.deleteByIds(indexName, ids, namespace, operation, afterDelete),
        getByIds: (ids, namespace) => vectors.getByIds(indexName, ids, namespace),
        query: (input) => vectors.query(indexName, input),
        upsert: (input, operation) => vectors.upsert(indexName, input, operation),
    };
};

export type { RagVectorStore, RagVectorStoreCapabilities };
export { VECTORIZE_CAPABILITIES, vectorizeStore };
