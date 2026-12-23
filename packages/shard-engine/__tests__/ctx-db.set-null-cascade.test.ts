import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * An `onDelete: "set null"` rewrite of a holder row takes the cascade verdict on the row it would store, as a cascading
 * removal takes it on the row it removes. A refusal fails the whole delete.
 */
const schema: SchemaLike = {
    tables: {
        comments: {
            indexes: [],
            relationMap: { note: { field: "noteId", kind: "one", onDelete: "set null", references: "_id", table: "notes" } },
            shape: { noteId: { kind: "string" }, pinned: { kind: "boolean" } },
        },
        notes: { indexes: [], relationMap: {}, shape: { body: { kind: "string" } } },
    },
};

let harness: ReturnType<typeof createSqliteExec>;

const setup = (): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    return createShardContextDatabase({ clock: () => 1, schema, sql: harness.sql });
};

// An update forbid on a pinned comment refuses any rewrite of it.
const unpinned = (table: string, row: Record<string, unknown>, next?: Record<string, unknown>): boolean =>
    next === undefined || table !== "comments" || row["pinned"] !== true;

/** One column of a stored row, or `undefined` when there is no such row. */
const fieldOf = async (writer: DatabaseWriterLike, table: string, id: string, field: string): Promise<unknown> => {
    const row = await writer.get(table, id);

    return row?.[field];
};

describe("ctx-db set-null cascade", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("is refused with the delete when a verdict protects the holder, leaving every row as it was", async () => {
        expect.assertions(4);

        const writer = setup();
        const note = await writer.insert("notes", { body: "n" });
        const comment = await writer.insert("comments", { noteId: note, pinned: true });

        await expect(writer.delete("notes", note, { verifyCascade: unpinned })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(writer.get("notes", note)).resolves.not.toBeNull();
        await expect(fieldOf(writer, "comments", comment, "noteId")).resolves.toBe(note);
        await expect(fieldOf(writer, "comments", comment, "pinned")).resolves.toBe(true);
    });

    it("is judged on the row it would store", async () => {
        expect.assertions(1);

        const writer = setup();
        const note = await writer.insert("notes", { body: "n" });

        await writer.insert("comments", { noteId: note, pinned: false });

        const seen: (Record<string, unknown> | undefined)[] = [];

        await writer.delete("notes", note, {
            verifyCascade: (_table, _row, next) => {
                seen.push(next);

                return true;
            },
        });

        expect(seen.map((next) => next?.["noteId"])).toStrictEqual([null]);
    });

    it("control: nulls the reference when nothing protects the holder, with or without a verdict", async () => {
        expect.assertions(3);

        const writer = setup();
        const first = await writer.insert("notes", { body: "1" });
        const second = await writer.insert("notes", { body: "2" });
        const loose = await writer.insert("comments", { noteId: first, pinned: false });
        const other = await writer.insert("comments", { noteId: second, pinned: true });

        await writer.delete("notes", first, { verifyCascade: unpinned });
        await writer.delete("notes", second);

        await expect(fieldOf(writer, "comments", loose, "noteId")).resolves.toBeNull();
        await expect(fieldOf(writer, "comments", other, "noteId")).resolves.toBeNull();
        await expect(writer.get("notes", first)).resolves.toBeNull();
    });
});
