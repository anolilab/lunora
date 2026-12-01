/**
 * The `@lunora/sql-store/dialect` entry, for dialect authors (`@lunora/d1`, `@lunora/hyperdrive`): the
 * dialect seam's types plus `asSql`, which narrows a fragment a dialect receives back to drizzle's `SQL`.
 * Drizzle-typed by design; the root entry must never import this module (see `sql-fragment.ts`).
 */
export { default as asSql } from "./as-sql";
export type { SqlDialect, SqlExec, SqlRunResult } from "./dialect-types";
export type { SqlFragment } from "./sql-fragment";
