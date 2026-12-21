import { v } from "@lunora/values";
import { describe, expect, it, vi } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * An insert's `verify` is taken on the row it writes. A policy gate in front of the store only sees the document the
 * caller passed, so a column the document leaves out and the store fills in (a schema's own default) would otherwise
 * land without ever being checked.
 */

/** A schema with its own default: `undefined` in, `"public"` out. */
const visibilityDefaultsToPublic = {
    "~standard": {
        validate: (value: unknown) => {
            return { value: value === undefined ? "public" : value };
        },
        vendor: "test",
        version: 1,
    },
} as const;

const schema = {
    tables: { notes: { indexes: [], shape: { name: v.string(), visibility: v.from(visibilityDefaultsToPublic) } } },
} as unknown as SchemaLike;

const notPublic = { verify: (row: Record<string, unknown>): boolean => row["visibility"] !== "public" };

const setup = (): ReturnType<typeof createShardContextDatabase> => {
    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    return createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql });
};

describe("insert verify", () => {
    it("refuses an insert whose default the verdict denies, and stores one it allows", async () => {
        expect.assertions(3);

        const writer = setup();

        await expect(writer.insert("notes", { name: "a" }, notPublic)).rejects.toMatchObject({ code: "FORBIDDEN", message: "insert denied by policy" });

        const id = await writer.insert("notes", { name: "b", visibility: "private" }, notPublic);

        await expect(writer.get("notes", id)).resolves.toMatchObject({ name: "b", visibility: "private" });
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [{ name: "b" }] });
    });

    it("hands the verdict to each row of insertMany", async () => {
        expect.assertions(2);

        const writer = setup();

        await expect(writer.insertMany!("notes", [{ name: "a", visibility: "private" }, { name: "b" }], notPublic)).rejects.toMatchObject({
            code: "FORBIDDEN",
        });

        // Row by row outside a transaction, as for any failure: a mutation's transaction takes the first one back.
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [{ name: "a" }] });
    });

    it("checks every row of insertManyUnsafe before it writes any", async () => {
        expect.assertions(2);

        const writer = setup();

        await expect(writer.insertManyUnsafe!("notes", [{ name: "a", visibility: "private" }, { name: "b" }], notPublic)).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(writer.findMany("notes", {})).resolves.toMatchObject({ page: [] });
    });

    it("forwards the verdict to the global writer on every insert path, which fills that table's defaults", async () => {
        expect.assertions(4);

        const globalSchema = { tables: { profiles: { indexes: [], shape: { name: v.string() }, shardMode: { kind: "global" } } } } as unknown as SchemaLike;
        const insert = vi.fn<DatabaseWriterLike["insert"]>(async () => "id-row");
        const insertMany = vi.fn<NonNullable<DatabaseWriterLike["insertMany"]>>(async (_table, documents) => documents.map(() => "id-row"));
        const { sql } = createSqliteExec();

        runShardMigrations(sql, globalSchema);

        const writer = createShardContextDatabase({
            clock: () => 1_700_000_000_000,
            globalDb: { writerFor: () => ({ insert, insertMany }) as unknown as DatabaseWriterLike },
            schema: globalSchema,
            sql,
        });

        await writer.insert("profiles", { name: "a" }, notPublic);
        await writer.insertMany!("profiles", [{ name: "b" }], notPublic);
        await writer.insertMany!("profiles", [{ name: "c" }], { ...notPublic, skipDuplicates: true });
        await writer.insertManyUnsafe!("profiles", [{ name: "d" }], notPublic);

        expect(insert).toHaveBeenNthCalledWith(1, "profiles", { name: "a" }, expect.objectContaining({ verify: notPublic.verify }));
        expect(insertMany).toHaveBeenNthCalledWith(1, "profiles", [{ name: "b" }], expect.objectContaining({ verify: notPublic.verify }));
        expect(insert).toHaveBeenNthCalledWith(2, "profiles", { name: "c" }, expect.objectContaining({ verify: notPublic.verify }));
        expect(insertMany).toHaveBeenNthCalledWith(2, "profiles", [{ name: "d" }], expect.objectContaining({ verify: notPublic.verify }));
    });
});
