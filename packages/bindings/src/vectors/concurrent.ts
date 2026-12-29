/**
 * Cap on parallel embedder/Vectorize fan-out within a single write or batch.
 * Shared by `upsertMany` (the batch path) and the per-mutation sync hook so
 * both bound their fan-out identically rather than letting one path spawn an
 * unbounded number of concurrent subrequests.
 */
const UPSERT_EMBED_CONCURRENCY = 8;

export default UPSERT_EMBED_CONCURRENCY;
