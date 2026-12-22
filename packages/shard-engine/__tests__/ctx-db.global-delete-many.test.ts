import type { Mock } from "vitest";
import { describe, expect, it, vi } from "vitest";

import type { BroadcastDelta, DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { TransactionHeadroomTracker } from "../src/transaction-headroom";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `deleteMany` on a `.global()` table goes to the D1 writer as one `deleteMany` call when the writer has one, and
 * each id is broadcast to this shard's live subscriptions once, as the writer reports it settled.
 */

const schema: SchemaLike = {
    tables: { profiles: { indexes: [], shape: { name: { _meta: { column: { notNull: true } }, kind: "string" } }, shardMode: { kind: "global" } } },
};

const ids = ["id-a", "id-b", "id-c"];

const setup = (globalDb: Partial<DatabaseWriterLike>, maxWrittenRows?: number): { deltas: Parameters<BroadcastDelta>[0][]; writer: DatabaseWriterLike } => {
    const deltas: Parameters<BroadcastDelta>[0][] = [];
    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    const writer = createShardContextDatabase({
        broadcast: (delta) => deltas.push(delta),
        clock: () => 1_700_000_000_000,
        globalDb: { writerFor: () => globalDb as DatabaseWriterLike },
        ...(maxWrittenRows === undefined ? {} : { headroom: new TransactionHeadroomTracker({ maxWrittenRows }) }),
        schema,
        sql,
    });

    return { deltas, writer };
};

type DeleteStub = DatabaseWriterLike["delete"];
type DeleteManyStub = NonNullable<DatabaseWriterLike["deleteMany"]>;

const batchingGlobal = (): { delete: Mock<DeleteStub>; deleteMany: Mock<DeleteManyStub> } => {
    return {
        delete: vi.fn<DeleteStub>(async () => undefined),
        // Reports the whole call as settled once, as the D1 writer does for a batch that commits.
        deleteMany: vi.fn<DeleteManyStub>(async (_table, batch, options) => {
            options?.onStored?.(batch);

            return { deleted: batch.length };
        }),
    };
};

const deleted = (keys: string[]): Parameters<BroadcastDelta>[0][] =>
    keys.map((key) => {
        return { key, op: "delete", table: "profiles" };
    });

describe("deleteMany on a .global() table", () => {
    it("hands the ids to the global writer once and broadcasts each in order", async () => {
        expect.assertions(4);

        const global = batchingGlobal();
        const { deltas, writer } = setup(global);

        await expect(writer.deleteMany?.("profiles", ids)).resolves.toStrictEqual({ deleted: 3 });

        expect(global.deleteMany).toHaveBeenCalledExactlyOnceWith("profiles", ids, expect.objectContaining({ limit: Number.POSITIVE_INFINITY }));
        expect(global.delete).not.toHaveBeenCalled();
        expect(deltas).toStrictEqual(deleted(ids));
    });

    it("broadcasts each id once when the global writer fails after storing a batch", async () => {
        expect.assertions(2);

        const failing = batchingGlobal();

        failing.deleteMany.mockImplementation(async (_table, batch, options) => {
            options?.onStored?.(batch.slice(0, 2));

            throw new Error("second batch lost");
        });

        const { deltas, writer } = setup(failing);

        await expect(writer.deleteMany?.("profiles", ids)).rejects.toThrow("second batch lost");

        // The settled ids as they landed, then the rest: the failed batch may still land.
        expect(deltas).toStrictEqual(deleted(ids));
    });

    it("keeps working against a global writer without deleteMany", async () => {
        expect.assertions(3);

        const remove = vi.fn<DeleteStub>(async () => undefined);
        const { deltas, writer } = setup({ delete: remove });

        await expect(writer.deleteMany?.("profiles", ids)).resolves.toStrictEqual({ deleted: 3 });

        expect(remove).toHaveBeenCalledTimes(3);
        expect(deltas).toStrictEqual(deleted(ids));
    });

    it("charges each id once, before the batch crosses", async () => {
        expect.assertions(3);

        const refused = batchingGlobal();

        await expect(setup(refused, 2).writer.deleteMany?.("profiles", ids)).rejects.toMatchObject({ code: "TRANSACTION_LIMIT_EXCEEDED" });

        expect(refused.deleteMany).not.toHaveBeenCalled();
        await expect(setup(batchingGlobal(), 3).writer.deleteMany?.("profiles", ids)).resolves.toStrictEqual({ deleted: 3 });
    });

    it("deleteWhere hands its matches to the global writer once", async () => {
        expect.assertions(2);

        const global = {
            ...batchingGlobal(),
            findMany: vi.fn<DatabaseWriterLike["findMany"]>(async () => {
                return {
                    continueCursor: "",
                    isDone: true,
                    page: ids.map((_id) => {
                        return { _id };
                    }),
                };
            }),
        };
        const { deltas, writer } = setup(global);

        await writer.deleteWhere?.("profiles", { name: "x" });

        expect(global.deleteMany).toHaveBeenCalledExactlyOnceWith("profiles", ids, expect.objectContaining({ limit: Number.POSITIVE_INFINITY }));
        expect(deltas).toStrictEqual(deleted(ids));
    });
});
