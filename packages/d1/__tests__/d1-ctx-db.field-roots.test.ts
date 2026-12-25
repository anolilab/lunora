import { DatabaseSync } from "node:sqlite";

import type { SchemaLike } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { v } from "../../values/src/v";
import type { D1Exec } from "../src/d1-ctx-db";
import { createD1CtxDb, runD1GlobalTableMigrations } from "../src/d1-ctx-db";

const schemaOf = (withSecret: boolean): SchemaLike =>
    ({
        tables: {
            docs: {
                indexes: [],
                shape: withSecret ? { ownerId: v.string(), secret: v.string(), title: v.string() } : { ownerId: v.string(), title: v.string() },
                shardMode: { kind: "global" },
            },
        },
    }) as unknown as SchemaLike;

/** A table provisioned with `secret`, filled, then re-provisioned from a schema that no longer declares it: the column and its values stay. */
const afterFieldRemoval = async (): Promise<any> => {
    const database = new DatabaseSync(":memory:");
    const exec: D1Exec = {
        all: async (query, parameters) => database.prepare(query).all(...(parameters as never[])),
        run: async (query, parameters) => {
            database.prepare(query).run(...(parameters as never[]));
        },
    };

    await runD1GlobalTableMigrations(exec, schemaOf(true));

    const before: any = createD1CtxDb({ exec, idGenerator: () => crypto.randomUUID(), schema: schemaOf(true) });

    await before.insert("docs", { ownerId: "u1", secret: "hunter2", title: "mine" });
    await before.insert("docs", { ownerId: "u2", secret: "swordfish", title: "theirs" });
    await runD1GlobalTableMigrations(exec, schemaOf(false));

    return createD1CtxDb({ exec, idGenerator: () => crypto.randomUUID(), schema: schemaOf(false) });
};

const refusedField = (field: string) => expect.objectContaining({ code: "BAD_REQUEST", message: expect.stringContaining(`"${field}"`) });

describe("d1 ctx-db field roots", () => {
    it("reads a declared field, the id and the creation time", async () => {
        expect.assertions(3);

        const writer = await afterFieldRemoval();

        const mine = await writer.findMany("docs", { where: { title: "mine" } });
        const ordered = await writer.findMany("docs", { orderBy: [{ _creationTime: "desc" }] });

        expect(mine.page).toHaveLength(1);
        expect(ordered.page).toHaveLength(2);
        await expect(writer.count("docs", { _id: { isNull: false } })).resolves.toBe(2);
    });

    it("refuses a where on a column the schema no longer declares", async () => {
        expect.assertions(3);

        const writer = await afterFieldRemoval();

        await expect(writer.findMany("docs", { where: { secret: "hunter2" } })).rejects.toStrictEqual(refusedField("secret"));
        await expect(writer.findMany("docs", { where: { secret: { gt: "s" } } })).rejects.toStrictEqual(refusedField("secret"));
        await expect(writer.findMany("docs", { where: { OR: [{ title: "mine" }, { NOT: { secret: "x" } }] } })).rejects.toStrictEqual(refusedField("secret"));
    });

    it("refuses an orderBy, a count and an aggregate on a removed column", async () => {
        expect.assertions(3);

        const writer = await afterFieldRemoval();

        await expect(writer.findMany("docs", { orderBy: [{ secret: "asc" }] })).rejects.toStrictEqual(refusedField("secret"));
        await expect(writer.count("docs", { where: { secret: "hunter2" } })).rejects.toStrictEqual(refusedField("secret"));
        await expect(writer.aggregate("docs", { field: "secret", op: "max" })).rejects.toStrictEqual(refusedField("secret"));
    });

    it("refuses a groupBy key or reducer field that is not declared", async () => {
        expect.assertions(2);

        const writer = await afterFieldRemoval();

        await expect(writer.groupBy("docs", { by: ["secret"] })).rejects.toStrictEqual(refusedField("secret"));
        await expect(writer.groupBy("docs", { agg: { field: "secret", op: "max" }, by: ["title"] })).rejects.toStrictEqual(refusedField("secret"));
    });

    it("refuses a field spelled in another case than the declared one", async () => {
        expect.assertions(5);

        const writer = await afterFieldRemoval();

        await expect(writer.findMany("docs", { where: { TITLE: "mine" } })).rejects.toStrictEqual(refusedField("TITLE"));
        await expect(writer.findMany("docs", { orderBy: [{ Title: "asc" }] })).rejects.toStrictEqual(refusedField("Title"));
        await expect(writer.groupBy("docs", { by: ["OwnerId"] })).rejects.toStrictEqual(refusedField("OwnerId"));
        await expect(writer.aggregate("docs", { field: "TITLE", op: "max" })).rejects.toStrictEqual(refusedField("TITLE"));
        await expect(writer.findMany("docs", { where: { ID: "x" } })).rejects.toStrictEqual(refusedField("ID"));
    });
});
