import type { Mock } from "vitest";
import { describe, expect, it, vi } from "vitest";

import type { BroadcastDelta, DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { ConflictError } from "../src/transaction";
import { TransactionHeadroomTracker } from "../src/transaction-headroom";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A bulk insert into a `.global()` table goes to the D1 writer as one `insertMany` call when the writer has one,
 * and each stored row is still broadcast to this shard's live subscriptions, in input order.
 */

const schema: SchemaLike = {
    tables: { profiles: { indexes: [], shape: { name: { _meta: { column: { notNull: true } }, kind: "string" } }, shardMode: { kind: "global" } } },
};

const rows = [{ name: "a" }, { name: "b" }, { name: "c" }];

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

type InsertStub = (table: string, document: Record<string, unknown>) => Promise<string>;
type InsertManyStub = NonNullable<DatabaseWriterLike["insertMany"]>;

const idOf = (document: Record<string, unknown>): string => `id-${String(document["name"])}`;

const batchingGlobal = (): { insert: Mock<InsertStub>; insertMany: Mock<InsertManyStub> } => {
    return {
        insert: vi.fn<InsertStub>(async () => "unused"),
        // Reports the whole batch as stored once, as the D1 writer does for a batch that commits.
        insertMany: vi.fn<InsertManyStub>(async (_table, documents, options) => {
            const ids = documents.map((document) => idOf(document));

            options?.onStored?.(ids, 0);

            return ids;
        }),
    };
};

const inserted = (ids: string[]): Parameters<BroadcastDelta>[0][] =>
    ids.map((id, index) => {
        return { key: id, op: "insert", row: { ...rows[index], _id: id }, table: "profiles" };
    });

describe("bulk inserts into a .global() table", () => {
    it("insertMany hands the batch to the global writer once and broadcasts each row in order", async () => {
        expect.assertions(4);

        const global = batchingGlobal();
        const { deltas, writer } = setup(global);

        await expect(writer.insertMany?.("profiles", rows)).resolves.toStrictEqual(["id-a", "id-b", "id-c"]);

        expect(global.insertMany).toHaveBeenCalledExactlyOnceWith(
            "profiles",
            rows,
            expect.objectContaining({ allowExplicitId: undefined, limit: Number.POSITIVE_INFINITY }),
        );
        expect(global.insert).not.toHaveBeenCalled();
        expect(deltas).toStrictEqual(inserted(["id-a", "id-b", "id-c"]));
    });

    it("insertManyUnsafe hands the batch over once with allowExplicitId and broadcasts each row in order", async () => {
        expect.assertions(4);

        const global = batchingGlobal();
        const { deltas, writer } = setup(global);

        await expect(writer.insertManyUnsafe?.("profiles", rows, { allowExplicitId: true })).resolves.toStrictEqual(["id-a", "id-b", "id-c"]);

        expect(global.insertMany).toHaveBeenCalledExactlyOnceWith(
            "profiles",
            rows,
            expect.objectContaining({ allowExplicitId: true, limit: Number.POSITIVE_INFINITY }),
        );
        expect(global.insert).not.toHaveBeenCalled();
        expect(deltas).toStrictEqual(inserted(["id-a", "id-b", "id-c"]));
    });

    it.each(["insertMany", "insertManyUnsafe"] as const)("%s broadcasts the rows stored before the global writer fails", async (method) => {
        expect.assertions(2);

        const failing = batchingGlobal();

        failing.insertMany.mockImplementation(async (_table, documents, options) => {
            options?.onStored?.(
                documents.slice(0, 2).map((document) => idOf(document)),
                0,
            );

            throw new Error("third row lost");
        });

        const { deltas, writer } = setup(failing);

        await expect(writer[method]?.("profiles", rows)).rejects.toThrow("third row lost");

        expect(deltas).toStrictEqual(inserted(["id-a", "id-b"]));
    });

    it("keeps skipDuplicates on the per-row loop, with a null in the skipped row's slot", async () => {
        expect.assertions(3);

        const global = batchingGlobal();

        global.insert.mockImplementation(async (_table: string, document: Record<string, unknown>) => {
            if (document["name"] === "b") {
                throw new ConflictError("duplicate", "unique");
            }

            return `id-${String(document["name"])}`;
        });

        const { deltas, writer } = setup(global);

        await expect(writer.insertMany?.("profiles", rows, { skipDuplicates: true })).resolves.toStrictEqual(["id-a", null, "id-c"]);

        expect(global.insertMany).not.toHaveBeenCalled();
        expect(deltas.map((delta) => delta.key)).toStrictEqual(["id-a", "id-c"]);
    });

    it.each(["insertMany", "insertManyUnsafe"] as const)("%s keeps working against a global writer without insertMany", async (method) => {
        expect.assertions(3);

        const insert = vi.fn<InsertStub>(async (_table, document) => idOf(document));
        const { deltas, writer } = setup({ insert });

        await expect(writer[method]?.("profiles", rows)).resolves.toStrictEqual(["id-a", "id-b", "id-c"]);

        expect(insert).toHaveBeenCalledTimes(3);
        expect(deltas).toStrictEqual(inserted(["id-a", "id-b", "id-c"]));
    });

    it.each(["insertMany", "insertManyUnsafe"] as const)("%s charges each row once, before the batch crosses", async (method) => {
        expect.assertions(3);

        const refused = batchingGlobal();

        // Room for two rows; the batch asks for three.
        await expect(setup(refused, 2).writer[method]?.("profiles", rows)).rejects.toMatchObject({ code: "TRANSACTION_LIMIT_EXCEEDED" });

        expect(refused.insertMany).not.toHaveBeenCalled();

        // Charged twice per row, three rows would not fit a three-row ceiling.
        await expect(setup(batchingGlobal(), 3).writer[method]?.("profiles", rows)).resolves.toHaveLength(3);
    });
});
