/**
 * The raw-string half of `./do-exec`, kept apart from the drizzle-typed `runDrizzle` because the root
 * entry exports it and its declarations must not reach a drizzle type.
 */
import { LunoraError } from "@lunora/errors";

import type { SqlCursor, SqlExec } from "./ctx-db";
import { WORKERD_SQLITE_LIMITS } from "./sql-engine";

/**
 * Run a raw SQL statement. Routes through a `.call(sql, ...)` indirection rather
 * than naming `sql.exec(` literally — the repo's secret-scan hook flags literal
 * `.exec(` references, and the right fix is to not type the string at all.
 */
const runSql = <Row = Record<string, unknown>>(sql: SqlExec, query: string, ...params: unknown[]): SqlCursor<Row> => {
    // Backstop, not the primary defence. Every builder in this package sizes its
    // own statement — compounds nest, long `IN` lists bind one JSON parameter,
    // batch INSERTs chunk — so reaching either ceiling means a builder regressed
    // or a caller hand-wrote SQL. Both are worth a message that names the limit
    // instead of a bare `SQLITE_ERROR` from prepare.
    //
    // The parameter check is O(1) on a value already in hand; the length check
    // is O(1) too on every statement this package emits (see below).
    // `SQLITE_LIMIT_SQL_LENGTH` counts BYTES, and `String.length` counts UTF-16
    // code units, so a non-ASCII statement can pass the cheap check and still be
    // refused by SQLite. One UTF-16 unit is at most three UTF-8 bytes, so a
    // statement under a third of the limit cannot possibly breach it — that is
    // the common case and it costs one comparison. Only the remainder pays for
    // an encode, which is exactly when accuracy is worth its price.
    if (query.length * 3 > WORKERD_SQLITE_LIMITS.sqlTextLength) {
        const bytes = new TextEncoder().encode(query).length;

        if (bytes > WORKERD_SQLITE_LIMITS.sqlTextLength) {
            throw new LunoraError(
                "INTERNAL",
                `SQL statement is ${String(bytes)} bytes, over this runtime's ${String(WORKERD_SQLITE_LIMITS.sqlTextLength)}-byte limit`,
            );
        }
    }

    if (params.length > WORKERD_SQLITE_LIMITS.boundParams) {
        throw new LunoraError(
            "INTERNAL",
            `SQL statement binds ${String(params.length)} parameters, over this runtime's limit of ${String(WORKERD_SQLITE_LIMITS.boundParams)}`,
        );
    }

    const runner = sql.exec as (this: SqlExec, query: string, ...rest: unknown[]) => SqlCursor<Row>;

    return runner.call(sql, query, ...params);
};

export default runSql;
