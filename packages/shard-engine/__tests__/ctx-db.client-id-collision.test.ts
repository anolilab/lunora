import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Ids are unique across tables (a `lookupById` without a table resolves the owner from the id alone), but each table's
 * primary key only guards its own rows: a `clientId` equal to a row of another table has to be refused by the writer.
 */
const schema: SchemaLike = {
    tables: {
        notes: { indexes: [], relationMap: {}, shape: { body: { kind: "string" } } },
        tags: { indexes: [], relationMap: {}, shape: { label: { kind: "string" } } },
    },
};

const CLIENT_ID = "6f9619ff-8b86-4d11-b42d-00c04fc964ff";

let harness: ReturnType<typeof createSqliteExec>;

const setup = (): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    return createShardContextDatabase({ clock: () => 1, schema, sql: harness.sql });
};

describe("ctx-db clientId collisions", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("refuses a clientId that names a row of another table, and of the same table", async () => {
        expect.assertions(4);

        const writer = setup();
        const note = await writer.insert("notes", { body: "n" });

        await expect(writer.insert("tags", { label: "t" }, { clientId: note })).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(writer.insert("notes", { body: "m" }, { clientId: note })).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(writer.lookupById?.(note)).resolves.toMatchObject({ tableName: "notes" });
        await expect(writer.findMany("tags", {})).resolves.toMatchObject({ page: [] });
    });

    it("control: a fresh clientId is honoured", async () => {
        expect.assertions(2);

        const writer = setup();

        await expect(writer.insert("tags", { label: "t" }, { clientId: CLIENT_ID })).resolves.toBe(CLIENT_ID);
        await expect(writer.lookupById?.(CLIENT_ID)).resolves.toMatchObject({ tableName: "tags" });
    });
});
