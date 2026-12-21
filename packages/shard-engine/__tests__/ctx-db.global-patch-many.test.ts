import type { Mock } from "vitest";
import { describe, expect, it, vi } from "vitest";

import type { BroadcastDelta, DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { TransactionHeadroomTracker } from "../src/transaction-headroom";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `patchMany` on a `.global()` table goes to the D1 writer as one `patchMany` call when the writer has one, and each
 * row is broadcast to this shard's live subscriptions once, as the writer reports it stored.
 */

const schema: SchemaLike = {
    tables: { profiles: { indexes: [], shape: { name: { _meta: { column: { notNull: true } }, kind: "string" } }, shardMode: { kind: "global" } } },
};

const patches = ["id-a", "id-b", "id-c"].map((id) => {
    return { id, patch: { name: `renamed-${id}` } };
});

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

type PatchStub = DatabaseWriterLike["patch"];
type PatchManyStub = NonNullable<DatabaseWriterLike["patchMany"]>;

const batchingGlobal = (): { patch: Mock<PatchStub>; patchMany: Mock<PatchManyStub> } => {
    return {
        patch: vi.fn<PatchStub>(async () => undefined),
        // Reports the whole call as stored once, as the D1 writer does for a batch that commits.
        patchMany: vi.fn<PatchManyStub>(async (_table, batch, options) => {
            options?.onStored?.(batch.map(({ id }) => id));

            return { patched: batch.length };
        }),
    };
};

const updated = (keys: string[]): Parameters<BroadcastDelta>[0][] =>
    keys.map((key) => {
        return { key, op: "update", table: "profiles" };
    });

const ids = patches.map(({ id }) => id);

describe("patchMany on a .global() table", () => {
    it("hands the patches to the global writer once and broadcasts each row in order", async () => {
        expect.assertions(4);

        const global = batchingGlobal();
        const { deltas, writer } = setup(global);

        await expect(writer.patchMany?.("profiles", patches)).resolves.toStrictEqual({ patched: 3 });

        expect(global.patchMany).toHaveBeenCalledExactlyOnceWith("profiles", patches, expect.objectContaining({ limit: Number.POSITIVE_INFINITY }));
        expect(global.patch).not.toHaveBeenCalled();
        expect(deltas).toStrictEqual(updated(ids));
    });

    it("broadcasts each row once when the global writer fails after storing a batch", async () => {
        expect.assertions(2);

        const failing = batchingGlobal();

        failing.patchMany.mockImplementation(async (_table, batch, options) => {
            options?.onStored?.(batch.slice(0, 2).map(({ id }) => id));

            throw new Error("second batch lost");
        });

        const { deltas, writer } = setup(failing);

        await expect(writer.patchMany?.("profiles", patches)).rejects.toThrow("second batch lost");

        // The stored rows as they landed, then the rest: the failed batch may still land.
        expect(deltas).toStrictEqual(updated(ids));
    });

    it("keeps working against a global writer without patchMany", async () => {
        expect.assertions(3);

        const patch = vi.fn<PatchStub>(async () => undefined);
        const { deltas, writer } = setup({ patch });

        await expect(writer.patchMany?.("profiles", patches)).resolves.toStrictEqual({ patched: 3 });

        expect(patch).toHaveBeenCalledTimes(3);
        expect(deltas).toStrictEqual(updated(ids));
    });

    it("charges each patch once, before the batch crosses", async () => {
        expect.assertions(3);

        const refused = batchingGlobal();

        await expect(setup(refused, 2).writer.patchMany?.("profiles", patches)).rejects.toMatchObject({ code: "TRANSACTION_LIMIT_EXCEEDED" });

        expect(refused.patchMany).not.toHaveBeenCalled();
        await expect(setup(batchingGlobal(), 3).writer.patchMany?.("profiles", patches)).resolves.toStrictEqual({ patched: 3 });
    });

    it("patchWhere hands its matches to the global writer once", async () => {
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

        await writer.patchWhere?.("profiles", { patch: { name: "x" }, where: { name: "y" } });

        expect(global.patchMany).toHaveBeenCalledExactlyOnceWith(
            "profiles",
            ids.map((id) => {
                return { id, patch: { name: "x" } };
            }),
            expect.objectContaining({ limit: Number.POSITIVE_INFINITY }),
        );
        expect(deltas).toStrictEqual(updated(ids));
    });
});

describe("patchMany per-entry options", () => {
    const verify = (): boolean => false;

    it("hands each entry's options to the global writer's patchMany unchanged", async () => {
        expect.assertions(1);

        const global = batchingGlobal();
        const { writer } = setup(global);
        const withVerify = patches.map((entry) => {
            return { ...entry, options: { verify } };
        });

        await writer.patchMany?.("profiles", withVerify);

        expect(global.patchMany.mock.calls[0]?.[1]).toStrictEqual(withVerify);
    });

    it("passes each entry's options to patch where the global writer has no patchMany", async () => {
        expect.assertions(1);

        const patch = vi.fn<PatchStub>(async () => undefined);
        const { writer } = setup({ patch });

        await writer.patchMany?.("profiles", [{ id: "id-a", options: { verify }, patch: { name: "x" } }]);

        expect(patch).toHaveBeenCalledExactlyOnceWith("profiles", "id-a", { name: "x" }, { verify });
    });

    it("takes each entry's verify on a shard-local table", async () => {
        expect.assertions(2);

        const local: SchemaLike = {
            tables: { notes: { indexes: [], shape: { name: { _meta: { column: { notNull: true } }, kind: "string" } } } },
        };
        const { sql } = createSqliteExec();

        runShardMigrations(sql, local);

        const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema: local, sql });
        const id = await writer.insert("notes", { name: "a" });

        await expect(writer.patchMany?.("notes", [{ id, options: { verify }, patch: { name: "b" } }])).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(writer.get("notes", id)).resolves.toMatchObject({ name: "a" });
    });
});
