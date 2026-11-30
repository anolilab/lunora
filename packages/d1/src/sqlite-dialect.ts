/**
 * The **SQLite** {@link SqlDialect} — the reference dialect Lunora's global
 * store core (`@lunora/sql-store`) was written against, and the one D1 injects.
 *
 * It assembles the engine-specific decisions from this package's existing
 * `dialect.ts` DDL helper (`sqlAffinityForKind`). Identifier quoting,
 * placeholders, upserts, NULL-safe equality and the value codec are not dialect
 * members — the store core builds statements through drizzle's SQLite dialect,
 * keyed off `name`, and runs `sqliteEncode`/`sqliteDecode` on every engine
 * regardless. Kept as a
 * separate module (not inlined into the runtime) so `@lunora/d1/dialect` can
 * re-export it for the CLI migration emitter, and so the Postgres/MySQL dialects
 * in `@lunora/hyperdrive/global` have a concrete template to mirror.
 */
import { renderSql } from "@lunora/shard-engine/sql";
import type { SqlDialect } from "@lunora/sql-store";
import { asSql } from "@lunora/sql-store/dialect";
import { sql } from "drizzle-orm";

import { MAX_D1_TABLE_COLUMNS, sqlAffinityForKind } from "./dialect";

/** Both workerd and `node:sqlite` phrase a UNIQUE-index breach as "UNIQUE constraint failed". */
const UNIQUE_VIOLATION_RE = /unique constraint failed/iu;

/**
 * The canonical SQLite dialect: column affinities, `RETURNING` support (both D1
 * and `node:sqlite`), and `sqlite_master` table probing. The rest of the
 * per-statement shaping is drizzle's. The value codec is NOT a dialect member —
 * the store core runs `sqliteEncode`/`sqliteDecode` on every engine.
 */
const sqliteDialect: SqlDialect = {
    companionTypes: {
        autoincrementPrimaryKey: "INTEGER PRIMARY KEY AUTOINCREMENT",
        integer: "INTEGER",
        key: "TEXT",
        real: "REAL",
        text: "TEXT",
    },
    columnType: sqlAffinityForKind,
    frameworkColumns: () => [
        { name: "id", type: "TEXT PRIMARY KEY" },
        { name: "_creationTime", type: "REAL NOT NULL" },
    ],
    isUniqueViolation: (error) => error instanceof Error && UNIQUE_VIOLATION_RE.test(error.message),
    maxTableColumns: MAX_D1_TABLE_COLUMNS,
    name: "sqlite",
    render: (query) => renderSql("sqlite", asSql(query)),
    // eslint-disable-next-line no-secrets/no-secrets -- false positive: the hint names a function, not a credential
    searchBackfillHint: "call backfillD1SearchIndexes with the store's exec from a host-side admin path",
    supportsFts5: true,
    supportsReturning: true,

    tableExists: (table) => sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${table}`,
};

export default sqliteDialect;
