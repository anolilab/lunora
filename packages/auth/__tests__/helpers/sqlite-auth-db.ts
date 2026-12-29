import type { DatabaseSync } from "node:sqlite";

import { getAuthTables } from "better-auth/db";

import type { LunoraAuthOptions } from "../../src/create-auth";
import { resolveAuthOptions } from "../../src/create-auth";
import type { SqlExecutor } from "../../src/sql-store";

/**
 * Shared `node:sqlite` backing for the suites that drive a **real** better-auth instance
 * over Lunora's SQL store.
 *
 * Shared rather than copied for the reason `helpers/do-storage.ts` gives about its own
 * double: the copies drift on the one detail that matters. They already had —
 * `integration.test.ts` materialised its schema from *raw* options while
 * `forget-password-route.test.ts` used resolved ones and carried a comment explaining
 * why raw is wrong. {@link materialiseAuthSchema} resolves internally so that divergence
 * cannot recur.
 */

/**
 * A {@link SqlExecutor} over an in-memory SQLite database.
 *
 * `DatabaseSync` is synchronous, so both methods resolve immediately; the async signature
 * exists to satisfy the executor seam D1 (genuinely async) also implements.
 */
const executorFor = (database: DatabaseSync): SqlExecutor => {
    return {
        all: (sql, parameters) => Promise.resolve(database.prepare(sql).all(...(parameters as never[])) as Record<string, unknown>[]),
        run: (sql, parameters) => {
            database.prepare(sql).run(...(parameters as never[]));

            return Promise.resolve();
        },
    };
};

/** Run `statements` in one SQLite transaction, as D1's `batch` does. */
const runInTransaction = async (database: DatabaseSync, statements: ReadonlyArray<{ params: ReadonlyArray<unknown>; sql: string }>): Promise<void> => {
    database.exec("BEGIN");

    try {
        for (const { params, sql } of statements) {
            database.prepare(sql).run(...(params as never[]));
        }

        database.exec("COMMIT");
    } catch (error) {
        database.exec("ROLLBACK");

        throw error;
    }
};

interface FakeD1Statement {
    all: () => Promise<{ results: Record<string, unknown>[] }>;
    bind: (...bound: unknown[]) => FakeD1Statement;
    query: string;
    run: () => Promise<void>;
    values: unknown[];
}

interface FakeD1 {
    batch: (statements: FakeD1Statement[]) => Promise<void>;
    prepare: (query: string) => FakeD1Statement;
}

/** A D1 binding over a real `node:sqlite` database: statements execute, so a missing table fails as it does on D1. */
const fakeD1 = (database: DatabaseSync): FakeD1 => {
    const statement = (query: string, values: unknown[] = []): FakeD1Statement => {
        return {
            all: async (): Promise<{ results: Record<string, unknown>[] }> => {
                return { results: database.prepare(query).all(...(values as never[])) };
            },
            bind: (...bound: unknown[]) => statement(query, bound),
            query,
            run: async (): Promise<void> => {
                database.prepare(query).run(...(values as never[]));
            },
            values,
        };
    };

    return {
        batch: async (statements) =>
            runInTransaction(
                database,
                statements.map(({ query, values }) => {
                    return { params: values, sql: query };
                }),
            ),
        prepare: (query: string) => statement(query),
    };
};

/** SQLite column affinity for a better-auth field type — `date` is REAL, as Lunora's own DDL declares `v.date()`. */
const affinity = (type: ReadonlyArray<string> | string): string => {
    if (type === "number" || type === "date") {
        return "REAL";
    }

    if (type === "boolean") {
        return "INTEGER";
    }

    return "TEXT";
};

/**
 * Materialise the tables `createAuth(options)` will actually read, so the store works
 * against real tables rather than implicit-table fakery.
 *
 * Takes the **caller's** options and resolves them here on purpose. The defaults
 * `resolveAuthOptions` fills change which tables `getAuthTables` emits — most visibly the
 * `rateLimit` table better-auth's default-on durable limiter writes to — and a missing one
 * surfaces as an opaque SQL error much later. Folding the resolve in means no caller can
 * pass raw options and get a subtly incomplete schema.
 */
const materialiseAuthSchema = (database: DatabaseSync, options: LunoraAuthOptions): void => {
    for (const table of Object.values(getAuthTables(resolveAuthOptions(options)))) {
        const columns = [
            `"id" TEXT PRIMARY KEY`,
            ...Object.entries(table.fields).map(([field, attribute]) => `"${attribute.fieldName ?? field}" ${affinity(attribute.type)}`),
        ];

        database.exec(`CREATE TABLE "${table.modelName}" (${columns.join(", ")})`);
    }
};

export { executorFor, fakeD1, materialiseAuthSchema, runInTransaction };
