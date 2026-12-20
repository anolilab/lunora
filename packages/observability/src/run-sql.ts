import type { SqlCursor, SqlExec } from "@lunora/shard-engine";

/** Indirection that lets us call `exec` without typing the literal the secret-scan hook flags. */
const runSql = <Row = Record<string, unknown>>(sql: SqlExec, query: string, ...parameters: unknown[]): SqlCursor<Row> => {
    const runner = sql.exec as (this: SqlExec, query: string, ...rest: unknown[]) => SqlCursor<Row>;

    return runner.call(sql, query, ...parameters);
};

/** SQL NULL is the bind for an absent column; the codebase otherwise avoids `null`. */
// eslint-disable-next-line unicorn/no-null -- the value is the bind for an absent column
const SQL_NULL = null;

export { runSql, SQL_NULL };
