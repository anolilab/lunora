import type { DatabaseWriterLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * An `onDelete: "set null"` rewrite of a holder row takes the cascade verdict on the row it would store, as a cascading
 * removal takes it on the row it removes.
 */

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const optionalString: ValidatorLike = {
    _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: "string" } },
    kind: "optional",
};

const schema = {
    tables: {
        comments: {
            indexes: [],
            relationMap: { note: { field: "noteId", kind: "one", onDelete: "set null", references: "_id", table: "notes" } },
            shape: { noteId: optionalString, pinned: col("boolean") },
            shardMode: { kind: "global" },
        },
        notes: { indexes: [], shape: { body: col("string") }, shardMode: { kind: "global" } },
    },
} as unknown as SchemaLike;

// An update forbid on a pinned comment refuses any rewrite of it.
const unpinned = (table: string, row: Record<string, unknown>, next?: Record<string, unknown>): boolean =>
    next === undefined || table !== "comments" || row["pinned"] !== true;

/** One column of a stored row, or `undefined` when there is no such row. */
const fieldOf = async (writer: DatabaseWriterLike, table: string, id: string, field: string): Promise<unknown> => {
    const row = await writer.get(table, id);

    return row?.[field];
};

describe("a set-null cascade on a global table", () => {
    it("is refused with the delete when a verdict protects the holder, leaving every row as it was", async () => {
        expect.assertions(4);

        const sqlite = createSqliteBatchHarness();

        try {
            const writer = createSqlCtxDb({ clock: () => 7, dialect: makeSqliteDialect(), exec: sqlite.exec, schema });
            const note = await writer.insert("notes", { body: "n" });
            const comment = await writer.insert("comments", { noteId: note, pinned: true });

            await expect(writer.delete("notes", note, { verifyCascade: unpinned })).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(writer.get("notes", note)).resolves.not.toBeNull();
            await expect(fieldOf(writer, "comments", comment, "noteId")).resolves.toBe(note);
            await expect(fieldOf(writer, "comments", comment, "pinned")).resolves.toBe(true);
        } finally {
            sqlite.close();
        }
    });

    it("control: nulls the reference when nothing protects the holder, with or without a verdict", async () => {
        expect.assertions(3);

        const sqlite = createSqliteBatchHarness();

        try {
            const writer = createSqlCtxDb({ clock: () => 7, dialect: makeSqliteDialect(), exec: sqlite.exec, schema });
            const first = await writer.insert("notes", { body: "1" });
            const second = await writer.insert("notes", { body: "2" });
            const loose = await writer.insert("comments", { noteId: first, pinned: false });
            const other = await writer.insert("comments", { noteId: second, pinned: true });

            await writer.delete("notes", first, { verifyCascade: unpinned });
            await writer.delete("notes", second);

            await expect(fieldOf(writer, "comments", loose, "noteId")).resolves.toBeUndefined();
            await expect(fieldOf(writer, "comments", other, "noteId")).resolves.toBeUndefined();
            await expect(writer.get("notes", first)).resolves.toBeNull();
        } finally {
            sqlite.close();
        }
    });
});
