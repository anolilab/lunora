/**
 * A single `insert` into a `.global()` table with the changelog on, against a **real** D1 binding in workerd.
 *
 * The Node suite folds the row and its change record into one `batch` over `node:sqlite` with a hand-written
 * `batch`. What only D1 can show: that `env.DB.batch` takes the INSERT and the record append as one call and commits
 * them together, and that a unique breach inside that batch is still the error `mapWriteError` turns into a
 * `ConflictError`, with neither statement applied.
 */
import type { SchemaLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE, ConflictError } from "@lunora/shard-engine";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { SqlCtxExec } from "../../src/ctx-db";
import { createSqlCtxDb } from "../../src/ctx-db";
import { col, d1Dialect, d1Exec } from "./_helpers/d1";

/** The shared D1 exec plus `batch` over `env.DB.batch`, counting each kind of call. */
const countingExec = (): { calls: { all: number; batch: number; run: number }; exec: SqlCtxExec } => {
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
                await env.DB.batch(statements.map((statement) => env.DB.prepare(statement.sql).bind(...statement.params)));
            },
            run: async (query, parameters) => {
                calls.run += 1;

                return d1Exec.run(query, parameters);
            },
        },
    };
};

/** One table per test (D1 storage is shared across the tests in this file). */
const notesSchema = (table: string): SchemaLike =>
    ({
        tables: {
            [table]: { indexes: [], shape: { body: col("string"), slug: col("string", { unique: true }) }, shardMode: { kind: "global" } },
        },
    }) as never;

const countOf = async (query: string, ...parameters: unknown[]): Promise<number> => {
    const row = await env.DB.prepare(query)
        .bind(...parameters)
        .first<{ count: number }>();

    return row?.count ?? -1;
};

const loggedIds = async (table: string): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "table" = ? ORDER BY "seq"`).bind(table).all<{ id: string }>();

    return rows.results.map((row) => row.id);
};

describe("single .global() insert with the changelog on, on D1 in workerd", () => {
    it("writes the row and its change record in one batch", async () => {
        expect.assertions(3);

        const table = "ic_one";
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        // Provisions the table and the change log, so the call below sends only its own writes.
        const warm = await writer.insert(table, { body: "warm", slug: "warm" });

        calls.all = 0;
        calls.batch = 0;
        calls.run = 0;

        const id = await writer.insert(table, { body: "a", slug: "a" });

        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });
        await expect(countOf(`SELECT COUNT(*) AS "count" FROM "${table}" WHERE "id" = ?`, id)).resolves.toBe(1);
        await expect(loggedIds(table)).resolves.toStrictEqual([warm, id]);
    });

    it("stores neither the row nor its change record when the row breaks a unique index", async () => {
        expect.assertions(3);

        const table = "ic_conflict";
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec: countingExec().exec, schema: notesSchema(table) });

        await writer.insert(table, { body: "taken", slug: "same" });

        const logBefore = await countOf(`SELECT COUNT(*) AS "count" FROM "${CDC_LOG_TABLE}" WHERE "table" = ?`, table);
        const error = await writer.insert(table, { body: "b", slug: "same" }).catch((error_: unknown) => error_);

        expect(error instanceof ConflictError && error.kind === "unique").toBe(true);
        await expect(countOf(`SELECT COUNT(*) AS "count" FROM "${table}"`)).resolves.toBe(1);
        await expect(countOf(`SELECT COUNT(*) AS "count" FROM "${CDC_LOG_TABLE}" WHERE "table" = ?`, table)).resolves.toBe(logBefore);
    });
});
