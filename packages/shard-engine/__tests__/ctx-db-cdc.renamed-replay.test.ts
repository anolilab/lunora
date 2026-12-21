import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { CdcChange, SchemaLike } from "../src/ctx-db";
import { applyCdcChanges, createShardCtxDb as createShardContextDatabase, readCdcChanges, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A changelog page written before a declared rename names the old table and carries the old field keys. Replayed through a
 * writer built from the renamed schema, it has to land under the names the schema holds now: a lagging replica pulls such
 * pages from its owner, and a point-in-time replay feeds a whole history that spans the rename.
 */
const clock = () => 1_700_000_000_000;

const string = (extra: Record<string, unknown> = {}) => {
    return { _meta: { column: { notNull: true, ...extra } }, kind: "string" };
};

const before: SchemaLike = { tables: { notes: { indexes: [], shape: { body: string() } } } };

const afterBoth: SchemaLike = {
    tables: { memos: { indexes: [], renamedFromTable: "notes", shape: { text: string({ renamedFrom: "body" }) } } },
};

const afterColumnOnly: SchemaLike = { tables: { notes: { indexes: [], shape: { text: string({ renamedFrom: "body" }) } } } };

let harness: ReturnType<typeof createSqliteExec>;

const recorded = (id: string, doc: Record<string, unknown>): CdcChange => {
    return { doc: { _id: id, ...doc }, id, op: "insert", seq: 1, table: "notes", ts: 1 };
};

describe("applyCdcChanges across a declared rename", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("replays a change recorded under the old table name and old field key onto the renamed table", async () => {
        expect.assertions(3);

        runShardMigrations(harness.sql, afterBoth, { cdc: true });

        const writer = createShardContextDatabase({ cdc: true, clock, schema: afterBoth, sql: harness.sql });
        const change = recorded("11111111-1111-4111-8111-111111111111", { body: "written before the rename" });

        await applyCdcChanges(writer, [change], afterBoth);

        await expect(writer.get("memos", change.id)).resolves.toMatchObject({ text: "written before the rename" });
        await expect(writer.get("memos", change.id)).resolves.not.toHaveProperty("body");
        // What the replay appended to this shard's own log already uses the current names.
        expect(readCdcChanges(harness.sql).changes.map((entry) => entry.table)).toStrictEqual(["memos"]);
    });

    it("rewrites only the field key on a column rename, and leaves a change that already uses the new key alone", async () => {
        expect.assertions(2);

        runShardMigrations(harness.sql, afterColumnOnly);

        const writer = createShardContextDatabase({ clock, schema: afterColumnOnly, sql: harness.sql });
        const old = recorded("22222222-2222-4222-8222-222222222222", { body: "old key" });
        const current = { ...recorded("33333333-3333-4333-8333-333333333333", { text: "new key" }), seq: 2 };

        await applyCdcChanges(writer, [old, current], afterColumnOnly);

        await expect(writer.get("notes", old.id)).resolves.toMatchObject({ text: "old key" });
        await expect(writer.get("notes", current.id)).resolves.toMatchObject({ text: "new key" });
    });

    it("refuses a change whose document holds both the old and the new key, and stores nothing", async () => {
        expect.assertions(2);

        runShardMigrations(harness.sql, afterBoth);

        const writer = createShardContextDatabase({ clock, schema: afterBoth, sql: harness.sql });
        const change = recorded("77777777-7777-4777-8777-777777777777", { body: "old", text: "new" });

        await expect(applyCdcChanges(writer, [change], afterBoth)).rejects.toThrow(/both "body" and "text"/u);
        await expect(writer.get("memos", change.id)).resolves.toBeNull();
    });

    it("replays a delete recorded under the old table name", async () => {
        expect.assertions(1);

        runShardMigrations(harness.sql, afterBoth);

        const writer = createShardContextDatabase({ clock, schema: afterBoth, sql: harness.sql });
        const id = await writer.insert("memos", { text: "doomed" });

        await applyCdcChanges(writer, [{ id, op: "delete", seq: 1, table: "notes", ts: 1 }], afterBoth);

        await expect(writer.get("memos", id)).resolves.toBeNull();
    });

    it("applies the batch exactly as recorded when no schema is passed", async () => {
        expect.assertions(1);

        runShardMigrations(harness.sql, afterBoth);

        const writer = createShardContextDatabase({ clock, schema: afterBoth, sql: harness.sql });

        await expect(applyCdcChanges(writer, [recorded("44444444-4444-4444-8444-444444444444", { body: "x" })])).rejects.toThrow(/unknown table: notes/u);
    });

    it("does not alias an old table name the schema still declares as a table of its own", async () => {
        expect.assertions(1);

        const both: SchemaLike = {
            tables: {
                memos: { indexes: [], renamedFromTable: "notes", shape: { text: string() } },
                notes: { indexes: [], shape: { body: string() } },
            },
        };

        runShardMigrations(harness.sql, both);

        const writer = createShardContextDatabase({ clock, schema: both, sql: harness.sql });
        const change = recorded("55555555-5555-4555-8555-555555555555", { body: "stays in notes" });

        await applyCdcChanges(writer, [change], both);

        await expect(writer.get("notes", change.id)).resolves.toMatchObject({ body: "stays in notes" });
    });

    it("keeps the pre-rename schema replaying as before", async () => {
        expect.assertions(1);

        runShardMigrations(harness.sql, before);

        const writer = createShardContextDatabase({ clock, schema: before, sql: harness.sql });
        const change = recorded("66666666-6666-4666-8666-666666666666", { body: "plain" });

        await applyCdcChanges(writer, [change], before);

        await expect(writer.get("notes", change.id)).resolves.toMatchObject({ body: "plain" });
    });
});
