/**
 * The SQL engine names, the rendered-statement shape and Workerd's SQLite limits: the drizzle-free half
 * of `./drizzle`. The root entry's declarations reach this module, so it must not name a drizzle type;
 * one would put every drizzle-orm declaration file into the program of every app.
 */

/**
 * The limits Workerd's SQLite build sets far below stock SQLite's, and the
 * single source every derived chunk size and budget in this package reads.
 *
 * These are platform facts, not tuning knobs: over any of them the statement
 * fails to prepare with `SQLITE_ERROR` rather than merely running slower. D1
 * runs the same build, so they bind on both engines this repo ships against.
 *
 * Written down once because they were previously re-derived by hand in five
 * places — a `Math.floor(100 / 3)` here, a literal `50` there — with nothing
 * tying them back to the limit they came from.
 * @see https://github.com/cloudflare/workerd/blob/main/src/workerd/util/sqlite.c%2B%2B
 */
const WORKERD_SQLITE_LIMITS = {
    /** `SQLITE_LIMIT_VARIABLE_NUMBER` — bound parameters per statement. Stock SQLite allows 500,000; D1 documents the same 100. */
    boundParams: 100,
    /** `SQLITE_LIMIT_COMPOUND_SELECT` — terms in one `UNION ALL` chain. Stock SQLite allows 500. */
    compoundSelect: 5,
    /** `SQLITE_LIMIT_LIKE_PATTERN_LENGTH` — bytes in a `LIKE`/`GLOB` pattern. Stock SQLite allows 50,000. */
    likePattern: 50,
    /** `SQLITE_LIMIT_SQL_LENGTH` — BYTES of statement text, not characters. Stock SQLite allows 1 GB. */
    sqlTextLength: 100_000,
} as const;

/** The SQL engine a render targets. */
export type SqlEngine = "mysql" | "postgres" | "sqlite";

/** A rendered statement: the engine-specific SQL text and its positional bound parameters. */
export interface RenderedSql {
    params: unknown[];
    sql: string;
}

export { WORKERD_SQLITE_LIMITS };
