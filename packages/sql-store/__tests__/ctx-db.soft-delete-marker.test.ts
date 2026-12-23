import type { DatabaseWriterLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * The soft-delete marker is the engine's own on a `.global()` table: a caller write that names it would soft-delete (or
 * restore) a row under the update or insert policy alone. Only `delete()` and `restore()` change it.
 */

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const optionalNumber: ValidatorLike = {
    _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: "number" } },
    kind: "optional",
};

const schema = {
    tables: {
        notes: {
            indexes: [],
            shape: { body: col("string"), deletedAt: optionalNumber },
            shardMode: { kind: "global" },
            softDeleteMode: { field: "deletedAt" },
        },
    },
} as unknown as SchemaLike;

const setup = (): { close: () => void; writer: ReturnType<typeof createSqlCtxDb> } => {
    const sqlite = createSqliteBatchHarness();

    return {
        close: () => {
            sqlite.close();
        },
        writer: createSqlCtxDb({ clock: () => 7, dialect: makeSqliteDialect(), exec: sqlite.exec, schema }),
    };
};

const refused = { code: "BAD_REQUEST" };

/** One column of a stored row, or `undefined` when there is no such row. */
const fieldOf = async (writer: DatabaseWriterLike, table: string, id: string, field: string): Promise<unknown> => {
    const row = await writer.get(table, id);

    return row?.[field];
};

describe("the soft-delete marker on a global table", () => {
    it("refuses every caller write that names it, and leaves the row live", async () => {
        expect.assertions(7);

        const { close, writer } = setup();

        try {
            const id = await writer.insert("notes", { body: "a" });

            await expect(writer.patch("notes", id, { deletedAt: 1 })).rejects.toMatchObject(refused);
            await expect(writer.patchMany?.("notes", [{ id, patch: { deletedAt: 1 } }])).rejects.toMatchObject(refused);
            await expect(writer.patchIf?.("notes", id, { patch: { deletedAt: 1 }, where: { body: "a" } })).rejects.toMatchObject(refused);
            await expect(writer.replace("notes", id, { body: "a", deletedAt: 1 })).rejects.toMatchObject(refused);
            await expect(writer.insert("notes", { body: "b", deletedAt: 1 })).rejects.toMatchObject(refused);
            await expect(writer.insert("notes", { body: "b", deletedAt: 1 }, { clientId: "6f9619ff-8b86-4d11-b42d-00c04fc964ff" })).rejects.toMatchObject(
                refused,
            );

            await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeUndefined();
        } finally {
            close();
        }
    });

    it("refuses a patch that would restore a tombstone, and a repeat of the stored marker is a no-op", async () => {
        expect.assertions(6);

        const { close, writer } = setup();

        try {
            const id = await writer.insert("notes", { body: "a", deletedAt: null });

            await writer.patch("notes", id, { body: "b", deletedAt: null });

            await expect(writer.patchIf?.("notes", id, { patch: { deletedAt: null }, where: { body: "b" } })).resolves.toMatchObject({ applied: true });
            await expect(fieldOf(writer, "notes", id, "body")).resolves.toBe("b");

            await writer.delete("notes", id);

            await expect(writer.patch("notes", id, { deletedAt: null })).rejects.toMatchObject(refused);
            await expect(writer.patchMany?.("notes", [{ id, patch: { deletedAt: null } }])).rejects.toMatchObject(refused);
            await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(7);

            await writer.restore?.("notes", id);

            // The restored row goes back whole with its marker cleared.
            await writer.replace("notes", id, { body: "c", deletedAt: null });

            await expect(fieldOf(writer, "notes", id, "body")).resolves.toBe("c");
        } finally {
            close();
        }
    });

    it("control: delete() and restore() move the marker, and a tombstone stays hidden from reads", async () => {
        expect.assertions(4);

        const { close, writer } = setup();

        try {
            const id = await writer.insert("notes", { body: "a" });

            await writer.delete("notes", id);

            await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(7);
            await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [] });

            await writer.restore?.("notes", id);

            await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeUndefined();
            await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [{ body: "a" }] });
        } finally {
            close();
        }
    });

    it("a replace of a tombstoned row keeps its marker", async () => {
        expect.assertions(2);

        const { close, writer } = setup();

        try {
            const id = await writer.insert("notes", { body: "a" });

            await writer.delete("notes", id);
            await writer.replace("notes", id, { body: "edited" });
            await writer.replace("notes", id, { body: "again", deletedAt: 7 });

            await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(7);
            await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [] });
        } finally {
            close();
        }
    });
});
