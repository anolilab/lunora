/**
 * `insertMany` on a `.global()` table against a **real** D1 binding in workerd.
 *
 * The Node suite runs the batched path over `node:sqlite` with a hand-written `batch`. What only D1 can show: that it
 * accepts the multi-row `VALUES` statements under its 100-bound-parameter limit, that `env.DB.batch` applies the rows
 * and their change records as one transaction, and that its unique-conflict error is the one `mapWriteError` turns
 * into a `ConflictError`. Invalid SQL for D1 throws out of `insertMany` here, so every case below fails on it.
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

/** One eligible table per test (D1 storage is shared across the tests in this file): no trigger, no companion index. */
const notesSchema = (table: string): SchemaLike =>
    ({
        tables: {
            [table]: { indexes: [], shape: { body: col("string"), n: col("number"), slug: col("string", { unique: true }) }, shardMode: { kind: "global" } },
        },
    }) as never;

const documents = (count: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_, index) => {
        return { body: `b${String(index)}`, n: index, slug: `s${String(index)}` };
    });

const storedIds = async (table: string): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "id" FROM "${table}" WHERE "n" >= 0 ORDER BY "n"`).all<{ id: string }>();

    return rows.results.map((row) => row.id);
};

const loggedIds = async (table: string, after: string[] = []): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "table" = ? ORDER BY "seq"`).bind(table).all<{ id: string }>();

    return rows.results.map((row) => row.id).filter((id) => !after.includes(id));
};

const countOf = async (query: string, ...parameters: unknown[]): Promise<number> => {
    const row = await env.DB.prepare(query)
        .bind(...parameters)
        .first<{ count: number }>();

    return row?.count ?? -1;
};

describe("batched .global() insertMany on D1 in workerd", () => {
    it("writes 50 rows and their change records in one batch, in input order", async () => {
        expect.assertions(4);

        const table = "im_fifty";
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        // Provisions the table and the change log, so the call below sends only its own writes.
        const warm = await writer.insert(table, { body: "warm", n: -1, slug: "warm" });

        calls.all = 0;
        calls.batch = 0;
        calls.run = 0;

        const ids = (await writer.insertMany?.(table, documents(50))) ?? [];

        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });
        expect(ids).toHaveLength(50);
        await expect(storedIds(table)).resolves.toStrictEqual(ids);
        await expect(loggedIds(table, [warm])).resolves.toStrictEqual(ids);
    });

    it("splits rows that do not fit one statement into several multi-row INSERTs", async () => {
        expect.assertions(2);

        const table = "im_wide";
        // 12 columns: 8 rows per statement under the 100-parameter limit, so 50 rows take 7 INSERTs.
        const shape = { n: col("number"), ...Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`f${String(index)}`, col("number")])) };
        const schema = { tables: { [table]: { indexes: [], shape, shardMode: { kind: "global" } } } } as never as SchemaLike;
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema });
        const row = (n: number): Record<string, unknown> => Object.fromEntries(Object.keys(shape).map((field) => [field, n]));

        await writer.insert(table, row(-1));
        calls.batch = 0;

        const ids =
            (await writer.insertMany?.(
                table,
                Array.from({ length: 50 }, (_, index) => row(index)),
            )) ?? [];

        expect(calls.batch).toBe(1);
        await expect(storedIds(table)).resolves.toStrictEqual(ids);
    });

    it("stores no row and no change record of a batch whose row 30 breaks a unique index", async () => {
        expect.assertions(3);

        const table = "im_conflict";
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec: countingExec().exec, schema: notesSchema(table) });

        await writer.insert(table, { body: "taken", n: -1, slug: "s29" });

        const rowsBefore = await countOf(`SELECT COUNT(*) AS "count" FROM "${table}"`);
        const logBefore = await countOf(`SELECT COUNT(*) AS "count" FROM "${CDC_LOG_TABLE}" WHERE "table" = ?`, table);
        const error = await writer.insertMany?.(table, documents(50)).catch((error_: unknown) => error_);

        expect(error instanceof ConflictError && error.kind === "unique").toBe(true);
        await expect(countOf(`SELECT COUNT(*) AS "count" FROM "${table}"`)).resolves.toBe(rowsBefore);
        await expect(countOf(`SELECT COUNT(*) AS "count" FROM "${CDC_LOG_TABLE}" WHERE "table" = ?`, table)).resolves.toBe(logBefore);
    });

    it("stores every row of a call split into two batches", async () => {
        expect.assertions(4);

        const table = "im_split";
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        const warm = await writer.insert(table, { body: "warm", n: -1, slug: "warm" });

        calls.batch = 0;

        const starts: number[] = [];
        // 5 columns: 20 rows per INSERT. 120 rows are 6 INSERTs and 120 records, past one batch of 100 statements:
        // the first batch holds 4 INSERTs (80 rows), the second the other 40.
        const ids = (await writer.insertMany?.(table, documents(120), { onStored: (_ids, start) => starts.push(start) })) ?? [];

        expect(calls.batch).toBe(2);
        expect(starts).toStrictEqual([0, 80]);
        await expect(storedIds(table)).resolves.toStrictEqual(ids);
        await expect(loggedIds(table, [warm])).resolves.toStrictEqual(ids);
    });
});
