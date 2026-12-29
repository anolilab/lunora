import { renderThrowingStub } from "./shard-bindings";

/**
 * The emitted ShardDO's Vectorize wiring: the `ctx.vectors` stub and build, and
 * the `vectorSync` adapter method shared by the auto-sync write hook and the
 * `backfillVectors` override. Split out of `emitShard`; all three are empty
 * without a vector index. `shardedIndexNames` lists the indexes owned by a
 * `.shardBy()`'d table, and the tenant namespacing only appears when it is
 * non-empty.
 */
const emitVectorFragments = (
    hasVectorIndexes: boolean,
    shardedIndexNames: ReadonlyArray<string>,
): { vectorsBuild: string; vectorsStub: string; vectorSyncMethod: string } => {
    const hasShardedVectors = shardedIndexNames.length > 0;
    const vectorsMissing = "ctx.vectors: no vectors configured. Pass `vectors` to createShardDO().";
    const vectorsStub = hasVectorIndexes
        ? renderThrowingStub("vectorsStub: VectorSearchLike", vectorsMissing, ["deleteByIds", "getByIds", "query", "upsert", "upsertMany", "upsertNow"])
        : "";

    // Vectorize indexes are account-global — a `.shardBy()` table's auto-sync
    // must scope upserts by this DO's own shard key (its tenant identity), or
    // every tenant's vectors land in one shared, unpartitioned namespace.
    // `currentShardKey()` returns the real key for a per-tenant DO instance and
    // the `ROOT_SHARD_NAME` sentinel for the single default DO, so mapping the
    // sentinel back to `undefined` keeps a root-mode write on this same schema
    // (e.g. a mixed app where only SOME vectorized tables are `.shardBy()`)
    // namespace-less, same as today. Gated on `hasShardedVectors` so a schema
    // with no `.shardBy()`'d vector table emits the bare call, unchanged.
    const vectorNamespaceField = hasShardedVectors ? "            const vectorShardKey = this.currentShardKey();\n" : "";
    const vectorNamespaceOption = hasShardedVectors ? "namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey, " : "";
    // Read side: `createContextVectors` needs the same namespace, since a namespace-less Vectorize query
    // matches the whole index. The sentinel mapping alone is not safe here. A write event only fires for a
    // table this instance owns, but `ctx.vectors` is one facade over EVERY index and takes any index name,
    // so a root-instance call could search or mutate every tenant's vectors in a sharded index.
    // `shardedIndexNames` makes the adapter throw on that call, while root-scoped indexes stay
    // namespace-less. Both keys are omitted without a sharded vector index.
    //
    // `deferAfterCommit` is always emitted: it holds `ctx.vectors.upsert` until the mutation COMMITS, as
    // `MutationCtx` documents (`upsertNow` writes inline). The auto-sync hook uses the same primitive, so
    // both drain in one ordered queue.
    const namespaceOptions = hasShardedVectors
        ? [
              "namespace: vectorShardKey === ROOT_SHARD_NAME ? undefined : vectorShardKey",
              `shardedIndexNames: [${shardedIndexNames.map((name) => JSON.stringify(name)).join(", ")}]`,
          ]
        : [];
    const vectorsContextOptions = ["deferAfterCommit: (work) => this.deferAfterCommit(work)", ...namespaceOptions];
    const vectorsContextOption = `, { ${vectorsContextOptions.join(", ")} }`;
    const rowVectorsOption = namespaceOptions.length > 0 ? `, { ${namespaceOptions.join(", ")} }` : "";
    const vectorsBuild = hasVectorIndexes
        ? `
            const vectorSync = this.vectorSync(env);
            // Vectorize lives outside this shard's SQLite, so a query whose result
            // depends on a similarity search cannot be proven current on reconnect —
            // an unrelated upsert (or a re-index) moves the matches without touching
            // \`__cdc_log\`. Only \`ctx.vectors\` is wrapped: the write-through
            // vector-sync hook keeps calling the bare facade. \`guardVectors\` then
            // refuses a protected table's index under \`.rls("required")\` and tags
            // the object so \`rls()\` / \`mask()\` can re-read each match through the
            // \`ctx.db\` they build; the same trusted-dispatch rule as \`ctx.db\`.
            const bareVectors = vectorSync?.vectors ?? vectorsStub;
            const vectors = guardVectors(markUnvouchableReads(bareVectors, onUntrackedRead, ["getByIds", "query"]), schema, options.trusted !== true);
`
        : "";

    // The one place the Vectorize adapters are assembled: `ctx.vectors` and its
    // write-through hook for `buildCtx`, and the batched page sync for the
    // `backfillVectors` override below — so the namespace scoping of all three
    // cannot drift apart. `undefined` when the app configured no `vectors`.
    const vectorSyncMethod = hasVectorIndexes
        ? `
        /** The tables with a vector index: only their writes are synced and recorded. */
        private readonly vectorTables: ReadonlySet<string> = new Set(vectorBackfillTargets(schema as unknown as VectorSchemaLike).map((target) => target.table));

        private vectorSync(env: Record<string, unknown>): { backfill: VectorBackfillSync; onWrite: WriteHook; tables: ReadonlySet<string>; vectors: VectorSearchLike } | undefined {
            if (!config.vectors) {
                return undefined;
            }

            const lunora = createVectors({ indexes: config.vectors(env) });
${vectorNamespaceField}            const vectors = createContextVectors(lunora${vectorsContextOption});
            const rowVectors = createRowVectors(lunora${rowVectorsOption});

            return {
                backfill: createVectorBackfillSync({ ${vectorNamespaceOption}schema: schema as unknown as VectorSchemaLike, vectors: rowVectors }),
                onWrite: createVectorSyncHook({ ${vectorNamespaceOption}schema: schema as unknown as VectorSchemaLike, vectors: rowVectors }),
                tables: this.vectorTables,
                vectors,
            };
        }

        // What the shard's alarm retries a failed or lost sync through.
        protected override vectorSyncTarget(): VectorSyncTarget | undefined {
            return this.vectorSync((this.env ?? {}) as Record<string, unknown>);
        }

        // \`__lunora_admin__:backfillVectors\`: the rows that predate a vector index,
        // a page at a time, each page ordered on the after-commit chain so it
        // never lands over a newer write's vector.
        protected override async runShardVectorBackfill(options: { maxPages?: number; restart?: boolean }): Promise<VectorBackfillProgress> {
            this.ensureMigrated();

            const vectorSync = this.vectorSync((this.env ?? {}) as Record<string, unknown>);

            if (!vectorSync) {
                throw new LunoraError("NOT_IMPLEMENTED", "vector backfill is unavailable: no vectors configured. Pass \`vectors\` to createShardDO().");
            }

            return backfillVectorIndexes(this.sql as SqlExec, vectorBackfillTargets(schema as unknown as VectorSchemaLike), vectorSync.backfill, {
                ...options,
                ordered: async (read, work) => this.runOrderedAfterWrites(read, work),
            });
        }
`
        : "";

    return { vectorSyncMethod, vectorsBuild, vectorsStub };
};

export default emitVectorFragments;
