import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A rename the schema DECLARES (`.renamedFrom("old")`) moves the stored data in place; a name that merely changed is
 * still a new, empty table or an unset field. Two schemas on one shard stand in for two deploys.
 */
const clock = () => 1_700_000_000_000;

const string = (extra: Record<string, unknown> = {}) => {
    return { _meta: { column: { notNull: true, ...extra } }, kind: "string" };
};

const before: SchemaLike = {
    tables: {
        notes: { indexes: [{ fields: ["body"], name: "by_body" }], shape: { body: string(), tags: { _meta: { column: { notNull: true } }, kind: "array" } } },
    },
};

/** The table renamed to `memos` and its `body` column to `text`, both declared. */
const afterBoth: SchemaLike = {
    tables: {
        memos: {
            indexes: [{ fields: ["text"], name: "by_text" }],
            renamedFromTable: "notes",
            shape: { tags: { _meta: { column: { notNull: true } }, kind: "array" }, text: string({ renamedFrom: "body" }) },
        },
    },
};

const afterColumnOnly: SchemaLike = {
    tables: {
        notes: {
            indexes: [{ fields: ["text"], name: "by_text" }],
            shape: { tags: { _meta: { column: { notNull: true } }, kind: "array" }, text: string({ renamedFrom: "body" }) },
        },
    },
};

/** Same names as {@link afterBoth}, with no declaration: what an unguarded rename looks like. */
const afterUndeclared: SchemaLike = {
    tables: {
        memos: { indexes: [{ fields: ["text"], name: "by_text" }], shape: { tags: { _meta: { column: { notNull: true } }, kind: "array" }, text: string() } },
    },
};

let harness: ReturnType<typeof createSqliteExec>;

const tableNames = (): string[] =>
    harness.sql
        .exec<{ name: string }>(String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\_\_%' ESCAPE '\' ORDER BY name`)
        .toArray()
        .map((row) => row.name);

const indexNames = (table: string): string[] =>
    harness.sql
        .exec<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY name`, table)
        .toArray()
        .map((row) => row.name);

/** The partial indexes that keep "does any row still hold the old key?" a probe rather than a scan. */
const oldKeyIndexNames = (table: string): string[] =>
    harness.sql
        .exec<{ name: string }>(
            String.raw`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND name LIKE '\_\_lunora\_oldkey\_\_%' ESCAPE '\' ORDER BY name`,
            table,
        )
        .toArray()
        .map((row) => row.name);

const docOf = (id: string, table = "notes"): string =>
    harness.sql.exec<{ doc: string }>(`SELECT __doc__ AS doc FROM ${table} WHERE id = ?`, id).toArray()[0]?.doc ?? "";

const seed = async (): Promise<string> => {
    runShardMigrations(harness.sql, before);

    const writer = createShardContextDatabase({ clock, schema: before, sql: harness.sql });

    return writer.insert("notes", { body: "written before the rename", tags: ["a", "b"] });
};

describe("runShardMigrations — a declared rename", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("renames a column in place: the stored value follows, the old key is gone, the index is rebuilt on the new field", async () => {
        expect.assertions(5);

        const id = await seed();

        runShardMigrations(harness.sql, afterColumnOnly);

        const writer = createShardContextDatabase({ clock, schema: afterColumnOnly, sql: harness.sql });

        await expect(writer.get("notes", id)).resolves.toMatchObject({ tags: ["a", "b"], text: "written before the rename" });
        await expect(writer.get("notes", id)).resolves.not.toHaveProperty("body");
        await expect(writer.findMany("notes", { where: { text: "written before the rename" } })).resolves.toHaveProperty("page.length", 1);
        expect(indexNames("notes")).toContain("notes_by_text");
        expect(harness.sql.exec<{ doc: string }>(`SELECT __doc__ AS doc FROM notes WHERE id = ?`, id).toArray()[0]?.doc).not.toContain('"body"');
    });

    it("moves a projected field's original value with the field, so a bigint survives a column rename exactly", async () => {
        expect.assertions(3);

        const exact = 2n ** 80n + 1n;
        const wallet: SchemaLike = { tables: { wallets: { indexes: [], shape: { balance: { kind: "bigint" } } } } };
        const renamed: SchemaLike = {
            tables: { wallets: { indexes: [], shape: { funds: { _meta: { column: { renamedFrom: "balance" } }, kind: "bigint" } } } },
        };

        runShardMigrations(harness.sql, wallet);

        const id = await createShardContextDatabase({ clock, schema: wallet, sql: harness.sql }).insert("wallets", { balance: exact });

        runShardMigrations(harness.sql, renamed);

        const document = await createShardContextDatabase({ clock, schema: renamed, sql: harness.sql }).get("wallets", id);

        expect(document).toMatchObject({ funds: exact });
        expect(document).not.toHaveProperty("balance");
        expect(harness.sql.exec<{ doc: string }>(`SELECT __doc__ AS doc FROM wallets WHERE id = ?`, id).toArray()[0]?.doc).not.toContain('"balance"');
    });

    it("renames a column whose new name differs from the old only by case, since JSON keys are case-sensitive", async () => {
        expect.assertions(2);

        const id = await seed();
        const afterCase: SchemaLike = {
            tables: {
                notes: {
                    indexes: [],
                    shape: { Body: string({ renamedFrom: "body" }), tags: { _meta: { column: { notNull: true } }, kind: "array" } },
                },
            },
        };

        runShardMigrations(harness.sql, afterCase);

        const document = await createShardContextDatabase({ clock, schema: afterCase, sql: harness.sql }).get("notes", id);

        expect(document).toMatchObject({ Body: "written before the rename" });
        expect(document).not.toHaveProperty("body");
    });

    it("renames a table in place: every row survives, the old table is gone, and its indexes move to the new name", async () => {
        expect.assertions(5);

        const id = await seed();

        runShardMigrations(harness.sql, afterBoth);

        const writer = createShardContextDatabase({ clock, schema: afterBoth, sql: harness.sql });

        await expect(writer.get("memos", id)).resolves.toMatchObject({ tags: ["a", "b"], text: "written before the rename" });
        expect(tableNames()).not.toContain("notes");
        expect(tableNames()).toContain("memos");
        expect(indexNames("memos")).toStrictEqual(expect.arrayContaining(["memos__by_creation", "memos_by_text"]));
        expect(indexNames("memos").filter((name) => name.startsWith("notes"))).toHaveLength(0);
    });

    it("drops the old-named indexes of a table renamed on a database that predates the index ledger", async () => {
        expect.assertions(2);

        await seed();
        // A shard last woken before the ledger existed: its framework indexes are not recorded anywhere.
        harness.sql.exec(`DROP TABLE __lunora_framework_indexes`);

        runShardMigrations(harness.sql, afterBoth);

        expect(indexNames("memos").filter((name) => name.startsWith("notes"))).toHaveLength(0);
        expect(indexNames("memos")).toStrictEqual(expect.arrayContaining(["memos__by_creation", "memos_by_text"]));
    });

    it("is idempotent: the hint left in the schema does nothing on the next cold start", async () => {
        expect.assertions(3);

        const id = await seed();

        runShardMigrations(harness.sql, afterBoth);
        runShardMigrations(harness.sql, afterBoth);

        const writer = createShardContextDatabase({ clock, schema: afterBoth, sql: harness.sql });

        await expect(writer.get("memos", id)).resolves.toMatchObject({ text: "written before the rename" });
        expect(oldKeyIndexNames("memos")).toStrictEqual(["__lunora_oldkey__memos__body"]);
        expect(tableNames()).toStrictEqual(["memos"]);
    });

    it("renames back and forth: the second rename is not skipped as already applied", async () => {
        expect.assertions(2);

        const id = await seed();
        const afterRevert: SchemaLike = {
            tables: {
                notes: {
                    indexes: [],
                    shape: { body: string({ renamedFrom: "text" }), tags: { _meta: { column: { notNull: true } }, kind: "array" } },
                },
            },
        };

        runShardMigrations(harness.sql, afterColumnOnly);
        runShardMigrations(harness.sql, afterRevert);
        runShardMigrations(harness.sql, afterColumnOnly);

        const writer = createShardContextDatabase({ clock, schema: afterColumnOnly, sql: harness.sql });

        await expect(writer.get("notes", id)).resolves.toMatchObject({ text: "written before the rename" });
        await expect(writer.get("notes", id)).resolves.not.toHaveProperty("body");
    });

    it("does not rename without the declaration: the data stays under the old name and the new table starts empty", async () => {
        expect.assertions(3);

        const id = await seed();

        runShardMigrations(harness.sql, afterUndeclared);

        const writer = createShardContextDatabase({ clock, schema: afterUndeclared, sql: harness.sql });

        await expect(writer.findMany("memos", { limit: 10 })).resolves.toHaveProperty("page.length", 0);
        expect(tableNames()).toStrictEqual(["memos", "notes"]);
        expect(harness.sql.exec<{ id: string }>(`SELECT id FROM notes WHERE id = ?`, id).toArray()).toHaveLength(1);
    });

    it("provisions a fresh database normally when the declared old name never existed", async () => {
        expect.assertions(2);

        runShardMigrations(harness.sql, afterBoth);

        const writer = createShardContextDatabase({ clock, schema: afterBoth, sql: harness.sql });
        const id = await writer.insert("memos", { tags: [], text: "first row" });

        await expect(writer.get("memos", id)).resolves.toMatchObject({ text: "first row" });
        expect(tableNames()).toStrictEqual(["memos"]);
    });

    it("refuses a table rename when both tables hold data, naming both", async () => {
        expect.assertions(1);

        await seed();
        runShardMigrations(harness.sql, afterUndeclared);

        expect(() => runShardMigrations(harness.sql, afterBoth)).toThrow(/both "notes" and "memos"/u);
    });

    it("refuses a column rename when a row holds both the old and the new key, and rewrites nothing", async () => {
        expect.assertions(2);

        const id = await seed();

        harness.sql.exec(`UPDATE notes SET __doc__ = json_set(__doc__, '$.text', 'already here') WHERE id = ?`, id);

        expect(() => runShardMigrations(harness.sql, afterColumnOnly)).toThrow(/both "body" and "text"/u);
        expect(harness.sql.exec<{ doc: string }>(`SELECT __doc__ AS doc FROM notes WHERE id = ?`, id).toArray()[0]?.doc).toContain('"body"');
    });

    it("moves a row the previous release wrote under the old key after the rename already ran, on the next cold start", async () => {
        expect.assertions(4);

        const id = await seed();

        runShardMigrations(harness.sql, afterColumnOnly);

        // A rollback: the old release stores the field under its old name.
        harness.sql.exec(`UPDATE notes SET __doc__ = json_remove(json_set(__doc__, '$.body', 'written during the rollback'), '$.text') WHERE id = ?`, id);

        runShardMigrations(harness.sql, afterColumnOnly);

        const writer = createShardContextDatabase({ clock, schema: afterColumnOnly, sql: harness.sql });

        await expect(writer.get("notes", id)).resolves.toMatchObject({ text: "written during the rollback" });
        await expect(writer.get("notes", id)).resolves.not.toHaveProperty("body");
        expect(docOf(id)).not.toContain('"body"');

        // And the cold start after that has nothing left to move.
        runShardMigrations(harness.sql, afterColumnOnly);

        expect(docOf(id)).toContain('"text"');
    });

    it("refuses a later cold start when a rollback left a row holding both keys, and rewrites nothing", async () => {
        expect.assertions(2);

        const id = await seed();

        runShardMigrations(harness.sql, afterColumnOnly);
        harness.sql.exec(`UPDATE notes SET __doc__ = json_set(__doc__, '$.body', 'old release patched this row') WHERE id = ?`, id);

        expect(() => runShardMigrations(harness.sql, afterColumnOnly)).toThrow(/both "body" and "text"/u);
        expect(docOf(id)).toContain('"body"');
    });

    it("recovers a rollback on a database whose rename ran under the permanent marker, which is no longer consulted", async () => {
        expect.assertions(2);

        const id = await seed();

        harness.sql.exec(`CREATE TABLE __lunora_declared_renames (key TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`);
        harness.sql.exec(`INSERT INTO __lunora_declared_renames (key, applied_at) VALUES ('column:notes:body>text', 1)`);
        // The state that release left: renamed once, then a rollback wrote the old key.
        harness.sql.exec(`UPDATE notes SET __doc__ = json_remove(json_set(__doc__, '$.body', 'rolled back'), '$.text') WHERE id = ?`, id);

        runShardMigrations(harness.sql, afterColumnOnly);

        await expect(createShardContextDatabase({ clock, schema: afterColumnOnly, sql: harness.sql }).get("notes", id)).resolves.toMatchObject({
            text: "rolled back",
        });
        expect(docOf(id)).not.toContain('"body"');
    });

    it("answers 'does a row still hold the old key?' from a partial index, not a scan of the table", async () => {
        expect.assertions(2);

        await seed();
        runShardMigrations(harness.sql, afterColumnOnly);

        expect(oldKeyIndexNames("notes")).toStrictEqual(["__lunora_oldkey__notes__body"]);

        const plan = harness.sql
            .exec<{ detail: string }>(`EXPLAIN QUERY PLAN SELECT 1 AS present FROM notes WHERE json_type(__doc__, '$."body"') IS NOT NULL LIMIT 1`)
            .toArray()
            .map((row) => row.detail)
            .join(" ");

        expect(plan).toContain("__lunora_oldkey__notes__body");
    });

    it("moves the probe index with a table rename and drops the one of a column renamed back", async () => {
        expect.assertions(3);

        const id = await seed();

        runShardMigrations(harness.sql, afterBoth);

        expect(oldKeyIndexNames("memos")).toStrictEqual(["__lunora_oldkey__memos__body"]);

        // Back to the original table name and column: the old key of the first rename is the live key again.
        const revertedTable: SchemaLike = {
            tables: {
                notes: {
                    indexes: [],
                    renamedFromTable: "memos",
                    shape: { body: string({ renamedFrom: "text" }), tags: { _meta: { column: { notNull: true } }, kind: "array" } },
                },
            },
        };

        runShardMigrations(harness.sql, revertedTable);

        expect(oldKeyIndexNames("notes")).toStrictEqual(["__lunora_oldkey__notes__text"]);
        await expect(createShardContextDatabase({ clock, schema: revertedTable, sql: harness.sql }).get("notes", id)).resolves.toMatchObject({
            body: "written before the rename",
        });
    });

    it("still renames when the probe index cannot be created", async () => {
        expect.assertions(2);

        const id = await seed();

        // A table already holds the index's name, so `CREATE INDEX` fails; the rename must not depend on it.
        harness.sql.exec(`CREATE TABLE "__lunora_oldkey__notes__body" (x INTEGER)`);

        runShardMigrations(harness.sql, afterColumnOnly);

        await expect(createShardContextDatabase({ clock, schema: afterColumnOnly, sql: harness.sql }).get("notes", id)).resolves.toMatchObject({
            text: "written before the rename",
        });
        expect(docOf(id)).not.toContain('"body"');
    });
});
