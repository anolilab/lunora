import type { Mock } from "vitest";
import { describe, expect, it, vi } from "vitest";

import type { BroadcastDelta, DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `deleteAll` on a `.global()` table erases it a page at a time. A page goes to the D1 writer as one `deleteMany`,
 * not one `delete` per id (a read and a write round trip each). The batch call carries no `hard` flag, so a hard
 * erase stays per-row once any table is soft-delete: the flag decides how that table, or a holder a cascade or
 * restrict check reaches, is deleted.
 */

const name = { _meta: { column: { notNull: true } }, kind: "string" };
const profiles = { indexes: [], shape: { name }, shardMode: { kind: "global" } };
const withSoftDelete: SchemaLike = {
    tables: {
        archive: { indexes: [], shape: { name }, shardMode: { kind: "global" }, softDeleteMode: { field: "deletedAt" } },
        profiles,
    },
} as never;
const withoutSoftDelete: SchemaLike = { tables: { profiles } } as never;

type DeleteStub = DatabaseWriterLike["delete"];
type DeleteManyStub = NonNullable<DatabaseWriterLike["deleteMany"]>;

const setup = (
    tableIds: string[],
    schema: SchemaLike = withSoftDelete,
): {
    deltas: Parameters<BroadcastDelta>[0][];
    global: { delete: Mock<DeleteStub>; deleteMany: Mock<DeleteManyStub> };
    remaining: () => string[];
    writer: DatabaseWriterLike;
} => {
    const remaining = new Set(tableIds);
    const global = {
        delete: vi.fn<DeleteStub>(async (_table, id) => {
            remaining.delete(id);
        }),
        deleteMany: vi.fn<DeleteManyStub>(async (_table, batch, options) => {
            for (const id of batch) {
                remaining.delete(id);
            }

            options?.onStored?.(batch);

            return { deleted: batch.length };
        }),
        findMany: async (_table: string, options?: { limit?: number }) => {
            const page = [...remaining].slice(0, options?.limit ?? remaining.size).map((id) => {
                return { _id: id };
            });

            return { continueCursor: null, isDone: true, page };
        },
    };
    const deltas: Parameters<BroadcastDelta>[0][] = [];
    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    const writer = createShardContextDatabase({
        broadcast: (delta) => deltas.push(delta),
        clock: () => 1_700_000_000_000,
        globalDb: { writerFor: () => global as unknown as DatabaseWriterLike },
        schema,
        sql,
    });

    return { deltas, global, remaining: () => [...remaining], writer };
};

describe("deleteAll on a .global() table", () => {
    it("hands each page to the global writer's deleteMany once, pinned to the table", async () => {
        expect.assertions(6);

        const { deltas, global, remaining, writer } = setup(["p1", "p2", "p3"]);

        await expect(writer.deleteAll?.("profiles", { chunkSize: 2 })).resolves.toStrictEqual({ deleted: 3 });

        expect(global.deleteMany.mock.calls.map(([table, ids]) => [table, ids])).toStrictEqual([
            ["profiles", ["p1", "p2"]],
            ["profiles", ["p3"]],
        ]);
        expect(global.delete).not.toHaveBeenCalled();
        expect(remaining()).toStrictEqual([]);
        expect(deltas.map((delta) => delta.key)).toStrictEqual(["p1", "p2", "p3"]);
        expect(deltas.every((delta) => delta.op === "delete" && delta.table === "profiles")).toBe(true);
    });

    it("batches a hard erase when no table is soft-delete", async () => {
        expect.assertions(3);

        const { global, remaining, writer } = setup(["p1", "p2"], withoutSoftDelete);

        await expect(writer.deleteAll?.("profiles", { hard: true })).resolves.toStrictEqual({ deleted: 2 });

        expect(global.deleteMany.mock.calls.map(([table, ids]) => [table, ids])).toStrictEqual([["profiles", ["p1", "p2"]]]);
        expect(remaining()).toStrictEqual([]);
    });

    it("keeps a hard erase of a plain table per-row, with its hard flag, once another table is soft-delete", async () => {
        expect.assertions(3);

        const { global, remaining, writer } = setup(["p1", "p2"]);

        await expect(writer.deleteAll?.("profiles", { hard: true })).resolves.toStrictEqual({ deleted: 2 });

        expect(global.delete.mock.calls.map(([table, id, options]) => [table, id, options?.hard])).toStrictEqual([
            ["profiles", "p1", true],
            ["profiles", "p2", true],
        ]);
        expect(remaining()).toStrictEqual([]);
    });

    it("keeps the per-row delete, with its hard flag, on a soft-delete table", async () => {
        expect.assertions(4);

        const { global, remaining, writer } = setup(["a1", "a2"]);

        await expect(writer.deleteAll?.("archive", { hard: true })).resolves.toStrictEqual({ deleted: 2 });

        expect(global.deleteMany).not.toHaveBeenCalled();
        expect(global.delete.mock.calls.map(([table, id, options]) => [table, id, options?.hard])).toStrictEqual([
            ["archive", "a1", true],
            ["archive", "a2", true],
        ]);
        expect(remaining()).toStrictEqual([]);
    });
});
