import type { ValidatorLike } from "@lunora/shard-engine";
import { renderSql } from "@lunora/shard-engine/sql";
import { env } from "cloudflare:test";
import { sql } from "drizzle-orm";

import asSql from "../../../src/as-sql";
import type { SqlCtxExec } from "../../../src/ctx-db";
import type { SqlDialect } from "../../../src/dialect";

/**
 * The D1 dialect and exec the workerd suites share: real D1 behind the `env.DB` binding, with the
 * column affinities and framework columns `@lunora/d1` gives it. Suites that need FTS5 take
 * {@link d1FtsDialect}; the rest take {@link d1Dialect}, which has it off.
 */

const UNIQUE_VIOLATION_RE = /unique constraint failed/iu;
const SQL_AFFINITY: Record<string, string> = { boolean: "INTEGER", number: "REAL" };

export const d1Dialect: SqlDialect = {
    columnType: (kind) => SQL_AFFINITY[kind ?? ""] ?? "TEXT",
    companionTypes: { autoincrementPrimaryKey: "INTEGER PRIMARY KEY AUTOINCREMENT", integer: "INTEGER", key: "TEXT", real: "REAL", text: "TEXT" },
    frameworkColumns: () => [
        { name: "id", type: "TEXT PRIMARY KEY" },
        { name: "_creationTime", type: "REAL NOT NULL" },
    ],
    isUniqueViolation: (error) => error instanceof Error && UNIQUE_VIOLATION_RE.test(error.message),
    maxTableColumns: 100,
    name: "sqlite",
    render: (query) => renderSql("sqlite", asSql(query)),
    supportsFts5: false,
    supportsReturning: true,
    tableExists: (table) => sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${table}`,
};

/** `@lunora/d1`'s dialect, FTS5 included — the layout D1 actually uses. */
export const d1FtsDialect: SqlDialect = { ...d1Dialect, supportsFts5: true };

export const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

export const d1Exec: SqlCtxExec = {
    all: async (query, parameters) => {
        const result = await env.DB.prepare(query)
            .bind(...parameters)
            .all();

        return result.results;
    },
    run: async (query, parameters) => {
        await env.DB.prepare(query)
            .bind(...parameters)
            .run();
    },
};

/** The {@link d1Exec} exec plus `batch` over `env.DB.batch`, counting each kind of call; `before` runs ahead of each batch. */
export const countingD1Exec = (
    before: () => Promise<void> = async () => undefined,
    onFailure: (error: unknown) => Promise<void> = async () => undefined,
): { calls: { all: number; batch: number; run: number }; exec: SqlCtxExec } => {
    const calls = { all: 0, batch: 0, run: 0 };

    return {
        calls,
        exec: {
            all: async (query, parameters) => {
                calls.all += 1;

                return d1Exec.all(query, parameters);
            },
            batch: async (statements) => {
                calls.batch += 1;
                await before();

                try {
                    await env.DB.batch(statements.map((statement) => env.DB.prepare(statement.sql).bind(...statement.params)));
                } catch (error) {
                    await onFailure(error);

                    throw error;
                }
            },
            run: async (query, parameters) => {
                calls.run += 1;

                return d1Exec.run(query, parameters);
            },
        },
    };
};

/** The `count` column of a single-row query, or -1 when it returns no row. */
export const countOf = async (query: string, ...parameters: unknown[]): Promise<number> => {
    const row = await env.DB.prepare(query)
        .bind(...parameters)
        .first<{ count: number }>();

    return row?.count ?? -1;
};
