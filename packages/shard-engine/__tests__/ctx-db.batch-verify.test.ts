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

            return createShardContextDatabase({ clock: () => 1, globalDb: globalDb as DatabaseWriterLike, schema, sql });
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
