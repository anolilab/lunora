/**
 * `@lunora/shard-engine/sql` — the exports whose types name drizzle-orm's `SQL` or `Name`.
 *
 * They are kept off the root entry because the root's declarations are in the program of every app
 * (through `@lunora/do`, `@lunora/runtime` and `@lunora/observability`), and one drizzle type in
 * them loads all of drizzle-orm's declaration files, about 400, whether the app uses drizzle or
 * not. The consumers are Lunora's own SQL stores. `scripts/check-dts-drizzle-free.js` holds the line.
 */
export { runDrizzle } from "./do-exec";
export { AGG_COUNT, AGG_KEY, AGG_VALUE, aggUpsertSql, createIndexSql, jsonPathSql, qualifiedJsonPathSql } from "./do-sql-drizzle";
export { param, renderSql, sqliteInList, unionAll } from "./drizzle";
export type { FtsWriteOptions } from "./fts-companion";
export { ftsCompanionDdl, ftsPurgeDocument, ftsUnmappedPage, ftsWriteDocument } from "./fts-companion";
export { default as rankPivotConditionSql } from "./rank-sql";
export { realReferenceSql } from "./where-fragments";
export type { WhereSqlStrategy } from "./where-sql";
export { assertNoForgedRelationMarker, compileWhereSql, serverInList } from "./where-sql";
