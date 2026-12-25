/**
 * The drizzle `SQL` twins of `./do-sql`'s string helpers. Kept out of `./do-sql` because the root
 * entry's declarations reach that module and must not reach a drizzle type; these are exported from
 * `@lunora/shard-engine/sql`.
 */
import type { Name, SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import type { RangeOperandType } from "../../../shared/json-field-path";
import { jsonPath, jsonTypeGuard, qualifiedJsonPath } from "./do-sql";
import { serializeSqlValue } from "./serialize-sql";
import { realReferenceSql } from "./where-fragments";
import type { WhereSqlStrategy } from "./where-sql";

/**
 * Drizzle field reference for the DO store. Wraps the string {@link jsonPath} in
 * `dsql.raw` to keep the **literal** `json_extract(__doc__, '$.field')` path —
 * binding the path as a parameter would defeat SQLite's expression indexes.
 *
 * The raw embed is injection-safe because `documentPath` (`./do-sql`) escapes the name
 * for both grammars it crosses — not because the name is trusted. Do not read
 * the older "field names come from schema-defined query keys" claim back into
 * this: it holds for the schema-sourced callers (indexes, TTL, relations), but
 * `ctx.db.<table>.findMany({ where, orderBy })` passes its keys through
 * `where-sql.ts`'s storage-blind compiler with no `definition.shape` lookup, so
 * a procedure that spreads an argument into `where` reaches here with a name off
 * the wire.
 */
const jsonPathSql = (field: string): SQL => dsql.raw(jsonPath(field));

/** Drizzle form of {@link jsonTypeGuard}, the `rangeTypeGuard` of the DO `where` strategy. */
const jsonTypeGuardSql = (field: string, type: RangeOperandType): SQL => dsql.raw(jsonTypeGuard(field, type));

/** Table-qualified twin of {@link jsonPathSql} for EXISTS correlation refs. */
const qualifiedJsonPathSql = (table: string, field: string): SQL => dsql.raw(qualifiedJsonPath(table, field));

/** A `CREATE [UNIQUE] INDEX IF NOT EXISTS <name> ON <table> (<columns>)` — the DO-local twin of sql-store's `createIndexIfNotExists` (single-engine SQLite, so no per-engine branching). */
const createIndexSql = (name: string, table: string, columns: SQL, unique: boolean): SQL =>
    dsql`CREATE ${unique ? dsql`UNIQUE ` : dsql``}INDEX IF NOT EXISTS ${dsql.identifier(name)} ON ${dsql.identifier(table)} (${columns})`;

/** The aggregate-companion column identifiers, built once and reused across every aggregate statement (drizzle `SQL` chunks are immutable + safe to share). */
const AGG_KEY: Name = dsql.identifier("__key__");
const AGG_VALUE: Name = dsql.identifier("__value__");
const AGG_COUNT: Name = dsql.identifier("__count__");

/**
 * An aggregate-counter upsert: `INSERT INTO <agg> (__key__, __value__, __count__)
 * VALUES (key, value, count) ON CONFLICT(__key__) DO UPDATE SET <set>`. The
 * seeded value/count and the conflict-merge `set` vary per reducer (count / sum /
 * avg / min / max); the INSERT + ON CONFLICT scaffold is shared here.
 */
const aggUpsertSql = (aggTable: string, key: unknown, value: unknown, count: unknown, set: SQL): SQL =>
    dsql`INSERT INTO ${dsql.identifier(aggTable)} (${AGG_KEY}, ${AGG_VALUE}, ${AGG_COUNT}) VALUES (${key}, ${value}, ${count}) ON CONFLICT(${AGG_KEY}) DO UPDATE SET ${set}`;

/** DO drizzle `where` strategy (flat): fields via `json_extract`, ranges bracketed by `json_type`, values via {@link serializeSqlValue}. The one root every DO `where` strategy extends. */
const doWhereSqlStrategy: WhereSqlStrategy = {
    fieldRef: jsonPathSql,
    realReference: realReferenceSql,
    rangeTypeGuard: jsonTypeGuardSql,
    serialize: serializeSqlValue,
};

export { AGG_COUNT, AGG_KEY, AGG_VALUE, aggUpsertSql, createIndexSql, doWhereSqlStrategy, jsonPathSql, jsonTypeGuardSql, qualifiedJsonPathSql };
