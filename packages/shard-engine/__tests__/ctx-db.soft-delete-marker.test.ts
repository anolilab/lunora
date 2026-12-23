import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The soft-delete marker is the engine's own: a caller write that names it would soft-delete (or restore) a row under
 * the update or insert policy alone, skipping the delete policy, its forbids and every `onDelete` rule. Only `delete()`
 * and `restore()` change it; a trusted replay (CDC, import) still writes it.
 */
const schema: SchemaLike = {
    tables: {
        notes: {
            indexes: [],
            relationMap: {},
            shape: { body: { kind: "string" }, deletedAt: { kind: "number" } },
            softDeleteMode: { field: "deletedAt" },
        },
        plain: { indexes: [], relationMap: {}, shape: { deletedAt: { kind: "number" } } },
    },
};

let harness: ReturnType<typeof createSqliteExec>;

const setup = (): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    return createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });
};

const refused = { code: "BAD_REQUEST" };

/** One column of a stored row, or `undefined` when there is no such row. */
const fieldOf = async (writer: DatabaseWriterLike, table: string, id: string, field: string): Promise<unknown> => {
    const row = await writer.get(table, id);

    return row?.[field];
};

describe("ctx-db soft-delete marker", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("refuses every caller write that names the marker, and leaves the row live", async () => {
        expect.assertions(11);

        const writer = setup();
        const id = await writer.insert("notes", { body: "a" });

        await expect(writer.patch("notes", id, { deletedAt: 1 })).rejects.toMatchObject(refused);
        await expect(writer.patchMany?.("notes", [{ id, patch: { deletedAt: 1 } }])).rejects.toMatchObject(refused);
        await expect(writer.patchWhere?.("notes", { patch: { deletedAt: 1 }, where: { body: "a" } })).rejects.toMatchObject(refused);
        await expect(writer.patchWhere?.("notes", { patch: { deletedAt: 1 }, where: { body: "nobody" } })).rejects.toMatchObject(refused);
        await expect(writer.patchIf?.("notes", id, { patch: { deletedAt: 1 }, where: { body: "a" } })).rejects.toMatchObject(refused);
        await expect(writer.replace("notes", id, { body: "a", deletedAt: 1 })).rejects.toMatchObject(refused);
        await expect(writer.insert("notes", { body: "b", deletedAt: 1 })).rejects.toMatchObject(refused);
        await expect(writer.insert("notes", { body: "b", deletedAt: 1 }, { clientId: "6f9619ff-8b86-4d11-b42d-00c04fc964ff" })).rejects.toMatchObject(refused);
        await expect(writer.insertMany?.("notes", [{ body: "b", deletedAt: 1 }])).rejects.toMatchObject(refused);
        await expect(writer.insertManyUnsafe?.("notes", [{ body: "b", deletedAt: 1 }])).rejects.toMatchObject(refused);

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeUndefined();
    });

    it("refuses a patch that would tombstone a live row, and one that would restore through patch", async () => {
        expect.assertions(4);

        const writer = setup();
        const id = await writer.insert("notes", { body: "a" });

        await expect(writer.patch("notes", id, { deletedAt: 5 })).rejects.toMatchObject(refused);

        await writer.delete("notes", id);

        await expect(writer.patch("notes", id, { deletedAt: null })).rejects.toMatchObject(refused);
        await expect(writer.patchMany?.("notes", [{ id, patch: { deletedAt: null } }])).rejects.toMatchObject(refused);
        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(1_700_000_000_000);
    });

    it("control: a write that repeats the stored marker is a no-op", async () => {
        expect.assertions(6);

        const writer = setup();
        const id = await writer.insert("notes", { body: "a", deletedAt: null });

        await writer.patch("notes", id, { deletedAt: null, body: "b" });
        await writer.patchMany?.("notes", [{ id, patch: { deletedAt: null } }]);
        await writer.patchWhere?.("notes", { patch: { deletedAt: null }, where: { body: "b" } });

        await expect(writer.patchIf?.("notes", id, { patch: { deletedAt: null }, where: { body: "b" } })).resolves.toMatchObject({ applied: true });
        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeNull();

        await writer.delete("notes", id);
        await writer.patch("notes", id, { deletedAt: 1_700_000_000_000 });

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(1_700_000_000_000);

        await writer.restore?.("notes", id);

        // The row as read after restore() goes back whole, marker included.
        const restored = (await writer.get("notes", id)) as Record<string, unknown>;

        await writer.replace("notes", id, { body: "c", deletedAt: restored["deletedAt"] });

        await expect(fieldOf(writer, "notes", id, "body")).resolves.toBe("c");
        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeNull();
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [{ body: "c" }] });
    });

    it("control: a table without .softDelete() takes a column of that name like any other", async () => {
        expect.assertions(1);

        const writer = setup();
        const id = await writer.insert("plain", { deletedAt: 1 });

        await writer.patch("plain", id, { deletedAt: 2 });

        await expect(fieldOf(writer, "plain", id, "deletedAt")).resolves.toBe(2);
    });

    it("control: delete() and restore() move the marker, and a tombstone stays hidden from reads", async () => {
        expect.assertions(4);

        const writer = setup();
        const id = await writer.insert("notes", { body: "a" });

        await writer.delete("notes", id);

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(1_700_000_000_000);
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [] });

        await writer.restore?.("notes", id);

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeNull();
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [{ body: "a" }] });
    });

    it("a replace of a tombstoned row keeps its marker", async () => {
        expect.assertions(2);

        const writer = setup();
        const id = await writer.insert("notes", { body: "a" });

        await writer.delete("notes", id);
        await writer.replace("notes", id, { body: "edited" });
        await writer.replace("notes", id, { body: "again", deletedAt: 1_700_000_000_000 });

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(1_700_000_000_000);
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [] });
    });

    it("control: a trusted replay still writes the marker", async () => {
        expect.assertions(2);

        const writer = setup();
        const id = await writer.insert("notes", { _id: "n1", body: "a", deletedAt: 5 }, { allowExplicitId: true });

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBe(5);

        await writer.replace("notes", id, { body: "a" }, { allowExplicitId: true });

        await expect(fieldOf(writer, "notes", id, "deletedAt")).resolves.toBeUndefined();
    });
});
