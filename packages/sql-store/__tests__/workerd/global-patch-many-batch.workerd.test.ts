/**
 * `patchMany` on a `.global()` table against a **real** D1 binding in workerd.
 *
 * The Node suite runs the batched path over `node:sqlite` with a hand-written `batch`. What only D1 can show: that
 * `changes()` inside `env.DB.batch` reports the statement just before it, so the guard after each guarded UPDATE
 * passes when the UPDATE changed its row; that a guard whose UPDATE missed fails with an error naming the writer's
 * sentinel; and that the failure rolls the whole batch back, change records included, before the per-row fallback.
 */
import type { SchemaLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE } from "@lunora/shard-engine";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { SqlCtxExec } from "../../src/ctx-db";
import { createSqlCtxDb } from "../../src/ctx-db";
import { col, d1Dialect, d1Exec } from "./_helpers/d1";

/** The shared D1 exec plus `batch` over `env.DB.batch`, counting each kind of call; `before` runs ahead of each batch. */
const countingExec = (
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

/** One eligible table per test (D1 storage is shared across the tests in this file): no trigger, no companion index. */
const notesSchema = (table: string): SchemaLike =>
    ({
        tables: { [table]: { indexes: [], shape: { body: col("string"), n: col("number") }, shardMode: { kind: "global" } } },
    }) as never;

const documents = (count: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_, index) => {
        return { body: `b${String(index)}`, n: index };
    });

const edits = (ids: ReadonlyArray<string>): { id: string; patch: Record<string, unknown> }[] =>
    ids.map((id, index) => {
        return { id, patch: { body: `edited-${String(index)}` } };
    });

const bodies = async (table: string): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "body" FROM "${table}" ORDER BY "n"`).all<{ body: string }>();

    return rows.results.map((row) => row.body);
};

const updateRecords = async (table: string): Promise<string[]> => {
    const rows = await env.DB.prepare(`SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "table" = ? AND "op" = 'update' ORDER BY "seq"`)
        .bind(table)
        .all<{ id: string }>();

    return rows.results.map((row) => row.id);
};

describe("batched .global() patchMany on D1 in workerd", () => {
    it("patches 50 rows with one read and one batch, one change record per row", async () => {
        expect.assertions(3);

        const table = "pm_fifty";
        const { calls, exec } = countingExec();
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        const ids = ((await writer.insertMany?.(table, documents(50))) ?? []) as string[];

        calls.all = 0;
        calls.batch = 0;
        calls.run = 0;

        await writer.patchMany?.(table, edits(ids));

        expect(calls).toStrictEqual({ all: 1, batch: 1, run: 0 });
        await expect(bodies(table)).resolves.toStrictEqual(edits(ids).map((entry) => entry.patch["body"]));
        await expect(updateRecords(table)).resolves.toStrictEqual(ids);
    });

    it("aborts the whole batch when a row moved after the read, then patches every row one by one", async () => {
        expect.assertions(4);

        const table = "pm_moved";
        let moved = false;
        const seen: { atAbort?: string[]; message?: string; recordsAtAbort?: string[] } = {};
        let target = "";
        const { exec } = countingExec(
            async () => {
                if (!moved && target !== "") {
                    moved = true;
                    await env.DB.prepare(`UPDATE "${table}" SET "body" = 'concurrent', "_version" = COALESCE("_version", 0) + 1 WHERE "id" = ?`)
                        .bind(target)
                        .run();
                }
            },
            async (error) => {
                seen.message = error instanceof Error ? error.message : String(error);
                seen.atAbort = await bodies(table);
                seen.recordsAtAbort = await updateRecords(table);
            },
        );
        const writer = createSqlCtxDb({ cdc: true, dialect: d1Dialect, exec, schema: notesSchema(table) });
        const ids = ((await writer.insertMany?.(table, documents(10))) ?? []) as string[];

        target = ids[6] as string;

        await writer.patchMany?.(table, edits(ids));

        expect(seen.message).toContain("__lunora_patch_batch_conflict__");
        // Nothing of the aborted batch landed: rows 0-5, whose guards passed, were rolled back with it.
        expect({ bodies: seen.atAbort, records: seen.recordsAtAbort }).toStrictEqual({
            bodies: documents(10).map((document, index) => (index === 6 ? "concurrent" : document["body"])),
            records: [],
        });
        await expect(bodies(table)).resolves.toStrictEqual(edits(ids).map((entry) => entry.patch["body"]));
        await expect(updateRecords(table)).resolves.toStrictEqual(ids);
    });
});
