/**
 * `@lunora/sql-store` — the internal, dialect-parameterized SQL store core
 * shared by Lunora's `.global()` table backends.
 *
 * One ORM implementation (`createSqlCtxDb`) drives any SQL engine through a
 * `SqlDialect`: SQLite via `@lunora/d1`, and Postgres/MySQL (PlanetScale, Neon,
 * any Hyperdrive-reachable database) via `@lunora/hyperdrive`. Reactivity is
 * unaffected — the writer is injected as `globalDb` into `createShardCtxDb`,
 * whose `broadcast` hook drives live queries regardless of engine.
 *
 * This package is internal: consumers depend on `@lunora/d1` or
 * `@lunora/hyperdrive`, which assemble the concrete dialect and wrap the core.
 */
export type { ExportGlobalArgs, ExportRow, ImportError, ImportGlobalArgs, ImportResult, PreparedGlobalImportRow } from "./admin-export-import";
export { exportSqlGlobalRows, importSqlGlobalRows, prepareGlobalImportRow, selectGlobalTables } from "./admin-export-import";
export { globalColumnBackfill } from "./column-provisioning";
export type { SqlCtxDbOptions, SqlCtxExec } from "./ctx-db";
export {
    createSqlCtxDb,
    databaseOfWriter,
    decodeGlobalRow,
    readSqlCdcChangedTables,
    readSqlCdcChanges,
    readSqlCdcFloor,
    runSqlCdcMigration,
    sweepSqlCdcRetention,
} from "./ctx-db";
export { runSqlGlobalTableMigrations, runSqlGlobalTableMigrationsOnce } from "./ctx-db-global-provisioning";
export { runSqlAggregateMigrations, runSqlRankMigrations } from "./ctx-db-migrations";
export type { SqlSearchBackfillResult } from "./ctx-db-search";
export { backfillSqlSearchIndexes, runSqlSearchMigrations } from "./ctx-db-search";
export { migrateSearchState, SEARCH_STATE_TABLE } from "./ctx-db-search-state";
export type { SqlDialect, SqlExec, SqlRunResult } from "./dialect-types";
export type {
    FacetGlobalColumnOptions,
    GlobalFacetResult,
    GlobalFacetValue,
    GlobalFilterClause,
    GlobalTableInfo,
    GlobalTablePage,
    ReadGlobalTablePageOptions,
} from "./introspect";
export { facetSqlGlobalColumn, listSqlGlobalTables, readSqlGlobalTablePage } from "./introspect";
export type { QueryTimer } from "./query-timeout";
export { DEFAULT_QUERY_TIMEOUT_MS, SqlQueryTimeoutError } from "./query-timeout";
export type { SqlFragment } from "./sql-fragment";
export { decodeBigint, effectiveColumnKind, sqliteDecode, sqliteEncode, tryJsonParse } from "./value-codec";
