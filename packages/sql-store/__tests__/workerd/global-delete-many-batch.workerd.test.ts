/**
 * `deleteMany` on a `.global()` table against a **real** D1 binding in workerd.
 *
 * The Node suite runs the batched path over `node:sqlite` with a hand-written `batch`. What only D1 can show: that it
 * accepts the change-record `INSERT … SELECT … FROM (VALUES …)` and the `DELETE … IN` statements under its
 * 100-bound-parameter limit, and that `env.DB.batch` applies them as one transaction, so a record exists exactly for
 * a row the batch removed. Invalid SQL for D1 throws out of `deleteMany` here, so every case below fails on it.
 */
import type { SchemaLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE } from "@lunora/shard-engine";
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
        tables: { [table]: { indexes: [], shape: { body: col("string"), n: col("number") }, shardMode: { kind: "global" } } },
    }) as never;

const documents = (count: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_, index) => {
        return { body: `b${String(index)}`, n: index };
    });

const storedIds = async (table: string): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "id" FROM "${table}" ORDER BY "n"`).all<{ id: string }>();

    return rows.results.map((row) => row.id);
};

const deletionRecords = async (table: string): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "table" = ? AND "op" = 'delete' ORDER BY "seq"`)
        .bind(table)
        .all<{ id: string }>();

    return rows.results.map((row) => row.id);
};

describe("batched .global() deleteMany on D1 in workerd", () => {
    it("deletes 50 rows in one batch, recording each in input order", async () => {
        expect.assertions(3);

        const table = "dm_fifty";
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        const ids = ((await writer.insertMany?.(table, documents(60))) ?? []) as string[];
        const doomed = ids.slice(0, 50).toReversed();

        calls.all = 0;
        calls.batch = 0;
        calls.run = 0;

        await writer.deleteMany?.(table, doomed);

        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });
        await expect(storedIds(table)).resolves.toStrictEqual(ids.slice(50));
        await expect(deletionRecords(table)).resolves.toStrictEqual(doomed);
    });

    it("records no change for an unknown or repeated id", async () => {
        expect.assertions(2);

        const table = "dm_unknown";
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec: countingExec().exec, schema: notesSchema(table) });
        const ids = ((await writer.insertMany?.(table, documents(3))) ?? []) as string[];
        const [first, second] = ids as [string, string];

        await writer.deleteMany?.(table, ["missing-1", first, first, "missing-2", second]);

        await expect(storedIds(table)).resolves.toStrictEqual(ids.slice(2));
        await expect(deletionRecords(table)).resolves.toStrictEqual([first, second]);
    });

    it("splits 200 ids over several statements of one batch", async () => {
        expect.assertions(3);

        const table = "dm_wide";
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        const ids = ((await writer.insertMany?.(table, documents(200))) ?? []) as string[];

        calls.batch = 0;

        await writer.deleteMany?.(table, ids);

        expect(calls.batch).toBe(1);
        await expect(storedIds(table)).resolves.toStrictEqual([]);
        await expect(deletionRecords(table)).resolves.toStrictEqual(ids);
    });

    it("does not delete a checked row handed to someone else after the read: the guard aborts its batch on D1", async () => {
        expect.assertions(5);

        const table = "dm_moved";
        const schema = {
            tables: { [table]: { indexes: [], shape: { body: col("string"), n: col("number"), ownerId: col("string") }, shardMode: { kind: "global" } } },
        } as never as SchemaLike;
        let target = "";
        let moved = false;
        const seen: { atAbort?: string[]; message?: string } = {};
        const exec: SqlCtxExec = {
            ...countingExec().exec,
            batch: async (statements) => {
                if (!moved && target !== "" && statements.some((statement) => statement.params.includes(target))) {
                    moved = true;
                    await env.DB.prepare(`UPDATE "${table}" SET "ownerId" = 'u2', "_version" = COALESCE("_version", 0) + 1 WHERE "id" = ?`).bind(target).run();
                }

                try {
                    await env.DB.batch(statements.map((statement) => env.DB.prepare(statement.sql).bind(...statement.params)));
                } catch (error) {
                    seen.message = error instanceof Error ? error.message : String(error);
                    seen.atAbort = await storedIds(table);

                    throw error;
                }
            },
        };
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema });
        const ids = ((await writer.insertMany?.(
            table,
            documents(5).map((document) => {
                return { ...document, ownerId: "u1" };
            }),
        )) ?? []) as string[];
        const ownedByU1 = (row: Record<string, unknown>): boolean => row["ownerId"] === "u1";

        target = ids[2] as string;

        await expect(writer.deleteMany?.(table, ids, { verify: new Map(ids.map((id) => [id, ownedByU1])) })).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(seen.message).toContain("__lunora_batch_version_conflict__");
        // Nothing of the aborted batch landed, then the rows ahead of the moved one went one by one.
        expect(seen.atAbort).toStrictEqual(ids);
        await expect(storedIds(table)).resolves.toStrictEqual(ids.slice(2));
        await expect(deletionRecords(table)).resolves.toStrictEqual(ids.slice(0, 2));
    });
});
