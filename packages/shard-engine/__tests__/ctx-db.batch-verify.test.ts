import { describe, expect, it, vi } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A per-row `verify` on `deleteMany` / `patchMany` is taken on each row as it stands when that row is written, not
 * when the caller checked it: an earlier row's trigger can hand a later row to someone else in between.
 */

const text = { _meta: { column: { notNull: true } }, kind: "string" } as const;

/** `docs` rows owned by "U"; writing one runs a trigger that hands `b` to "V". */
const handsBToV = (op: "delete" | "update"): SchemaLike =>
    ({
        tables: {
            docs: {
                indexes: [],
                shape: { name: text, ownerId: text },
                triggerMap: {
                    handOver: {
                        handler: async (context: { db: DatabaseWriterLike }, event: { id: string }) => {
                            const b = await context.db.findFirst("docs", { where: { name: "b" } });

                            if (b !== null && b["_id"] !== event.id && b["ownerId"] === "U") {
                                await context.db.patch("docs", String(b["_id"]), { ownerId: "V" });
                            }
                        },
                        op,
                        timing: "after",
                    },
                },
            },
        },
    }) as never;

const setup = async (schema: SchemaLike): Promise<{ a: string; b: string; writer: DatabaseWriterLike }> => {
    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql });
    const a = await writer.insert("docs", { name: "a", ownerId: "U" });
    const b = await writer.insert("docs", { name: "b", ownerId: "U" });

    return { a, b, writer };
};

describe("per-row verify on a shard-local batch write", () => {
    it("deleteMany takes each id's verify on the row as deleting it finds it, so an earlier trigger's handover holds", async () => {
        expect.assertions(3);

        const { a, b, writer } = await setup(handsBToV("delete"));
        const ownedByU = (row: Record<string, unknown>): boolean => row["ownerId"] === "U";

        await expect(
            writer.deleteMany?.("docs", [a, b], {
                verify: new Map([
                    [a, ownedByU],
                    [b, ownedByU],
                ]),
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN", message: "delete denied by policy" });
        await expect(writer.get("docs", b)).resolves.toMatchObject({ ownerId: "V" });
        // A single delete of b now refuses the same way.
        await expect(writer.delete("docs", b, { verify: ownedByU })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("patchMany takes each entry's verify on the row as patching it finds it, so an earlier trigger's handover holds", async () => {
        expect.assertions(2);

        const { a, b, writer } = await setup(handsBToV("update"));
        const keptByU = {
            verify: (previous: Record<string, unknown>, next: Record<string, unknown>) => previous["ownerId"] === "U" && next["ownerId"] === "U",
        };

        await expect(
            writer.patchMany?.("docs", [
                { id: a, options: keptByU, patch: { name: "a2" } },
                { id: b, options: keptByU, patch: { name: "b" } },
            ]),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(writer.get("docs", b)).resolves.toMatchObject({ name: "b", ownerId: "V" });
    });

    it("deleteMany on a global table hands the verify map to the global writer, or each id's verdict to delete", async () => {
        expect.assertions(2);

        const schema: SchemaLike = { tables: { profiles: { indexes: [], shape: { name: text }, shardMode: { kind: "global" } } } };
        const verify = new Map([["id-a", (): boolean => true]]);
        const build = (globalDb: Partial<DatabaseWriterLike>): DatabaseWriterLike => {
            const { sql } = createSqliteExec();

            runShardMigrations(sql, schema);

            return createShardContextDatabase({ clock: () => 1, globalDb: { writerFor: () => globalDb as DatabaseWriterLike }, schema, sql });
        };
        const deleteMany = vi.fn<NonNullable<DatabaseWriterLike["deleteMany"]>>(async (_table, ids) => {
            return { deleted: ids.length };
        });
        const remove = vi.fn<DatabaseWriterLike["delete"]>(async () => undefined);

        await build({ delete: vi.fn<DatabaseWriterLike["delete"]>(), deleteMany }).deleteMany?.("profiles", ["id-a", "id-b"], { verify });
        await build({ delete: remove }).deleteMany?.("profiles", ["id-a", "id-b"], { verify });

        expect(deleteMany.mock.calls[0]?.[2]?.verify).toBe(verify);
        expect(remove.mock.calls.map((call) => call[2]?.verify)).toStrictEqual([verify.get("id-a"), undefined]);
    });
});

describe("verify on a delete that cascades", () => {
    it("judges only the targeted row, not the holder rows its cascade deletes", async () => {
        expect.assertions(2);

        const schema = {
            tables: {
                comments: {
                    indexes: [],
                    relationMap: { note: { field: "noteId", kind: "one", onDelete: "cascade", references: "_id", table: "notes" } },
                    shape: { noteId: text },
                },
                notes: { indexes: [], shape: { ownerId: text } },
            },
        } as unknown as SchemaLike;
        const { sql } = createSqliteExec();

        runShardMigrations(sql, schema);

        const writer = createShardContextDatabase({ clock: () => 1, schema, sql });
        const note = await writer.insert("notes", { ownerId: "U" });
        const comment = await writer.insert("comments", { noteId: note });

        // A comment has no ownerId, so the note's verdict would refuse it.
        await writer.delete("notes", note, { verify: (row) => row["ownerId"] === "U" });

        await expect(writer.get("notes", note)).resolves.toBeNull();
        await expect(writer.get("comments", comment)).resolves.toBeNull();
    });
});

describe("verifyCascade on a delete that cascades", () => {
    const schema = {
        tables: {
            comments: {
                indexes: [],
                relationMap: { note: { field: "noteId", kind: "one", onDelete: "cascade", references: "_id", table: "notes" } },
                shape: { noteId: text, pinned: { kind: "boolean" } },
            },
            notes: { indexes: [], shape: { ownerId: text } },
        },
    } as unknown as SchemaLike;
    const unpinned = (table: string, row: Record<string, unknown>): boolean => table !== "comments" || row["pinned"] !== true;

    const seeded = async (pinned: boolean): Promise<{ comment: string; note: string; writer: DatabaseWriterLike }> => {
        const { sql } = createSqliteExec();

        runShardMigrations(sql, schema);

        const writer = createShardContextDatabase({ clock: () => 1, schema, sql });
        const note = await writer.insert("notes", { ownerId: "U" });
        const comment = await writer.insert("comments", { noteId: note, pinned });

        return { comment, note, writer };
    };

    it("asks it about each holder, by the holder's table, and a refusal deletes nothing", async () => {
        expect.assertions(4);

        const { comment, note, writer } = await seeded(true);

        await expect(writer.delete("notes", note, { verifyCascade: unpinned })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(writer.deleteMany?.("notes", [note], { verifyCascade: unpinned })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(writer.get("notes", note)).resolves.not.toBeNull();
        await expect(writer.get("comments", comment)).resolves.not.toBeNull();
    });

    it("cascades as before when it allows each holder", async () => {
        expect.assertions(2);

        const { comment, note, writer } = await seeded(false);

        await writer.delete("notes", note, { verifyCascade: unpinned });

        await expect(writer.get("notes", note)).resolves.toBeNull();
        await expect(writer.get("comments", comment)).resolves.toBeNull();
    });
});
