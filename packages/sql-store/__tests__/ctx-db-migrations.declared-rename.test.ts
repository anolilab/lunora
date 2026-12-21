import type { CdcChange, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { applyCdcChanges } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import type { SqlCtxExec } from "../src/sql-exec";
import { createSqliteBatchHarness, createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * A `.global()` table or column the schema DECLARES renamed (`.renamedFrom("old")`) is renamed in place, so its rows come
 * along. A name that merely changed, with no declaration, is still a new empty table — nothing here pairs names by guess.
 *
 * Run against both provisioning routes: statement by statement, and the batched planner (which must hand a renamed table
 * to the same pre-pass, not plan around it).
 */
const dialect = makeSqliteDialect();

const column = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const table = (
    name: string,
    shape: Record<string, ValidatorLike>,
    extra: Record<string, unknown> = {},
    indexes: { fields: string[]; name: string }[] = [],
): SchemaLike => ({ tables: { [name]: { indexes, shape, shardMode: { kind: "global" }, ...extra } } }) as never;

const before = table("notes", { body: column("string"), score: column("number") }, {}, [{ fields: ["body"], name: "by_body" }]);

const afterColumn = table("notes", { score: column("number"), text: column("string", { renamedFrom: "body" }) }, {}, [{ fields: ["text"], name: "by_text" }]);

const afterTable = table("memos", { score: column("number"), text: column("string", { renamedFrom: "body" }) }, { renamedFromTable: "notes" }, [
    { fields: ["text"], name: "by_text" },
]);

const afterUndeclared = table("memos", { score: column("number"), text: column("string") }, {}, [{ fields: ["text"], name: "by_text" }]);

interface Harness {
    close: () => void;
    exec: SqlCtxExec;
}

const routes: [string, () => Harness][] = [
    ["statement by statement", createSqliteHarness],
    ["batched", createSqliteBatchHarness],
];

let harness: Harness;

const open = (schema: SchemaLike): ReturnType<typeof createSqlCtxDb> => createSqlCtxDb({ clock: () => 1, dialect, exec: harness.exec, schema });

/** Wraps the exec so the first read matching `matches` throws a transient (non-"missing") error, once. */
const failOnce = (matches: (query: string, parameters: ReadonlyArray<unknown>) => boolean): SqlCtxExec => {
    let armed = true;

    return {
        ...harness.exec,
        all: (query, parameters) => {
            if (armed && matches(query, parameters)) {
                armed = false;

                return Promise.reject(new Error("D1_ERROR: network connection lost"));
            }

            return harness.exec.all(query, parameters);
        },
    };
};

const columnsOf = async (tableName: string): Promise<string[]> => {
    const rows = await harness.exec.all(`SELECT name FROM pragma_table_info('${tableName}') ORDER BY name`, []);

    return rows.map((row) => String(row["name"]));
};

const names = async (type: "index" | "table"): Promise<string[]> => {
    const rows = await harness.exec.all(
        String.raw`SELECT name FROM sqlite_master WHERE type = ? AND name NOT LIKE '\_\_%' ESCAPE '\' AND sql IS NOT NULL ORDER BY name`,
        [type],
    );

    return rows.map((row) => String(row["name"]));
};

describe.each(routes)("global table renames (%s)", (_route, makeHarness) => {
    beforeEach(() => {
        harness = makeHarness();
    });

    afterEach(() => {
        harness.close();
    });

    it("renames a column in place and keeps its data, readable under the new name", async () => {
        expect.assertions(3);

        const old = open(before);
        const id = await old.insert("notes", { body: "written before the rename", score: 7 });

        const next = open(afterColumn);

        await expect(next.get("notes", id)).resolves.toMatchObject({ score: 7, text: "written before the rename" });
        await expect(next.findMany("notes", { where: { text: "written before the rename" } })).resolves.toHaveProperty("page.length", 1);
        await expect(next.get("notes", id)).resolves.not.toHaveProperty("body");
    });

    it("renames a table in place: rows survive and its indexes are recreated under the new name", async () => {
        expect.assertions(4);

        const old = open(before);
        const id = await old.insert("notes", { body: "written before the rename", score: 7 });

        const next = open(afterTable);

        await expect(next.get("memos", id)).resolves.toMatchObject({ score: 7, text: "written before the rename" });
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
        await expect(names("index")).resolves.toStrictEqual(expect.arrayContaining(["memos__by_creation", "memos_by_text"]));
        await expect(names("index")).resolves.not.toStrictEqual(expect.arrayContaining([expect.stringMatching(/^notes_/u)]));
    });

    it("sweeps the old indexes when the table was renamed before this pass, as a generated migration file leaves it", async () => {
        expect.assertions(3);

        const old = open(before);

        await old.insert("notes", { body: "kept", score: 1 });
        // What `migrate apply` leaves: the table moved, and only the declared index handled by name.
        await harness.exec.run(`ALTER TABLE "notes" RENAME TO "memos"`, []);

        await open(afterTable).findMany("memos", { limit: 1 });

        const ledger = await harness.exec.all(`SELECT name FROM "__lunora_framework_indexes" WHERE table_name = 'notes' COLLATE NOCASE`, []);

        await expect(names("index")).resolves.not.toStrictEqual(expect.arrayContaining([expect.stringMatching(/^notes_/u)]));
        await expect(names("index")).resolves.toStrictEqual(expect.arrayContaining(["memos__by_creation", "memos_by_text"]));
        expect(ledger).toHaveLength(0);
    });

    it("is inert once the old name is gone", async () => {
        expect.assertions(2);

        const old = open(before);
        const id = await old.insert("notes", { body: "kept", score: 1 });

        await open(afterTable).findMany("memos", { limit: 1 });

        await expect(open(afterTable).get("memos", id)).resolves.toMatchObject({ text: "kept" });
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
    });

    it("does not rename without the declaration: the rows stay under the old name", async () => {
        expect.assertions(3);

        const old = open(before);
        const id = await old.insert("notes", { body: "kept", score: 1 });

        await expect(open(afterUndeclared).findMany("memos", { limit: 10 })).resolves.toHaveProperty("page.length", 0);
        await expect(names("table")).resolves.toStrictEqual(["memos", "notes"]);
        await expect(old.get("notes", id)).resolves.toMatchObject({ body: "kept" });
    });

    it("refuses a table rename when both tables hold rows, and moves nothing", async () => {
        expect.assertions(3);

        await open(before).insert("notes", { body: "kept", score: 1 });
        await open(afterUndeclared).insert("memos", { score: 2, text: "also kept" });

        await expect(open(afterTable).findMany("memos", { limit: 1 })).rejects.toThrow(/both "notes" and "memos" and both have rows/u);
        await expect(names("table")).resolves.toStrictEqual(["memos", "notes"]);
        await expect(harness.exec.all(`SELECT 1 FROM "notes"`, [])).resolves.toHaveLength(1);
    });

    it("drops the empty new table an old-code isolate left beside the populated old one, then renames it", async () => {
        expect.assertions(4);

        const id = await open(before).insert("notes", { body: "kept", score: 1 });

        // The state a rollout overlap leaves: the new name exists but nothing was ever written to it.
        await open(afterUndeclared).findMany("memos", { limit: 1 });

        await expect(open(afterTable).get("memos", id)).resolves.toMatchObject({ score: 1, text: "kept" });
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
        await expect(names("index")).resolves.toStrictEqual(expect.arrayContaining(["memos__by_creation", "memos_by_text"]));
        await expect(names("index")).resolves.not.toStrictEqual(expect.arrayContaining([expect.stringMatching(/^notes_/u)]));
    });

    it("keeps the rows when a second isolate finishes the rename between this one's probe and its drop", async () => {
        expect.assertions(3);

        const id = await open(before).insert("notes", { body: "kept", score: 1 });

        await open(afterUndeclared).findMany("memos", { limit: 1 });

        // Both isolates have probed "notes holds rows, memos is empty". The other runs its whole pass now, so this one
        // reaches its drop with `memos` already the renamed, populated table.
        let overtaken = false;
        const racing = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: {
                ...harness.exec,
                all: async (query, parameters) => {
                    const rows = await harness.exec.all(query, parameters);

                    if (!overtaken && query.includes(`FROM "memos" LIMIT 1`)) {
                        overtaken = true;
                        await open(afterTable).findMany("memos", { limit: 1 });
                    }

                    return rows;
                },
            },
            schema: afterTable,
        });

        await expect(racing.get("memos", id)).resolves.toMatchObject({ score: 1, text: "kept" });
        expect(overtaken).toBe(true);
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
    });

    it("keeps a row the other release inserts into the empty table after it was probed, and refuses", async () => {
        expect.assertions(4);

        const id = await open(before).insert("notes", { body: "kept", score: 1 });

        await open(afterUndeclared).findMany("memos", { limit: 1 });

        // The probe has answered "memos is empty"; an isolate still on the old release writes to it before the drop.
        let inserted = false;
        const racing = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: {
                ...harness.exec,
                all: async (query, parameters) => {
                    const rows = await harness.exec.all(query, parameters);

                    if (!inserted && query.includes(`FROM "memos" LIMIT 1`)) {
                        inserted = true;
                        await harness.exec.run(`INSERT INTO "memos" ("id", "_creationTime", "score", "text") VALUES ('late', 1, 2, 'late')`, []);
                    }

                    return rows;
                },
            },
            schema: afterTable,
        });

        await expect(racing.get("memos", id)).rejects.toThrow(/"memos" gained rows after it was found empty/u);
        expect(inserted).toBe(true);
        await expect(harness.exec.all(`SELECT id FROM "memos"`, [])).resolves.toMatchObject([{ id: "late" }]);
        await expect(harness.exec.all(`SELECT id FROM "notes"`, [])).resolves.toHaveLength(1);
    });

    it("accepts a second isolate having dropped the empty old table first", async () => {
        expect.assertions(3);

        const id = await open(before).insert("notes", { body: "moved", score: 1 });

        await expect(open(afterTable).get("memos", id)).resolves.toMatchObject({ text: "moved" });

        await open(before).findMany("notes", { limit: 1 });

        let overtaken = false;
        const racing = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: {
                ...harness.exec,
                all: async (query, parameters) => {
                    const rows = await harness.exec.all(query, parameters);

                    if (!overtaken && query.includes(`FROM "memos" LIMIT 1`)) {
                        overtaken = true;
                        await open(afterTable).findMany("memos", { limit: 1 });
                    }

                    return rows;
                },
            },
            schema: afterTable,
        });

        await expect(racing.get("memos", id)).resolves.toMatchObject({ score: 1, text: "moved" });
        expect(overtaken).toBe(true);
    });

    it("drops the empty old table an old-code isolate recreated and keeps the populated new one", async () => {
        expect.assertions(6);

        const id = await open(before).insert("notes", { body: "moved", score: 1 });
        const renamed = open(afterTable);

        await expect(renamed.get("memos", id)).resolves.toMatchObject({ text: "moved" });

        // An isolate still on the old release provisions the name it knows, empty.
        await open(before).findMany("notes", { limit: 1 });

        await expect(names("table")).resolves.toStrictEqual(["memos", "notes"]);

        const ledgered = `SELECT name FROM "__lunora_framework_indexes" WHERE table_name = 'notes'`;

        // The recreated table's indexes are vouched for until it is dropped, and not after.
        await expect(harness.exec.all(ledgered, [])).resolves.not.toHaveLength(0);
        await expect(open(afterTable).get("memos", id)).resolves.toMatchObject({ score: 1, text: "moved" });
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
        await expect(harness.exec.all(ledgered, [])).resolves.toHaveLength(0);
    });

    it("keeps the new table when both are empty", async () => {
        expect.assertions(2);

        await open(before).findMany("notes", { limit: 1 });
        await open(afterUndeclared).findMany("memos", { limit: 1 });

        await expect(open(afterTable).findMany("memos", { limit: 1 })).resolves.toHaveProperty("page.length", 0);
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
    });

    it("refuses, naming the empty table, when the database will not drop it", async () => {
        expect.assertions(2);

        await open(before).insert("notes", { body: "kept", score: 1 });
        await open(afterUndeclared).findMany("memos", { limit: 1 });

        const stubborn = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: {
                ...harness.exec,
                batch: (statements) =>
                    statements.some((statement) => statement.sql.startsWith("DROP TABLE"))
                        ? Promise.reject(new Error("FOREIGN KEY constraint failed"))
                        : (harness.exec.batch?.(statements) ?? Promise.resolve()),
                run: (query, parameters) =>
                    query.startsWith("DROP TABLE") ? Promise.reject(new Error("FOREIGN KEY constraint failed")) : harness.exec.run(query, parameters),
            },
            schema: afterTable,
        });

        await expect(stubborn.findMany("memos", { limit: 1 })).rejects.toThrow(
            /"memos" is empty, but it could not be (?:dropped|replaced by "notes") \(FOREIGN KEY constraint failed\)/u,
        );
        await expect(names("table")).resolves.toStrictEqual(["memos", "notes"]);
    });

    it("refuses a column rename when the table holds both columns", async () => {
        expect.assertions(1);

        await open(before).insert("notes", { body: "kept", score: 1 });
        await harness.exec.run(`ALTER TABLE "notes" ADD COLUMN "text" TEXT`, []);

        await expect(open(afterColumn).findMany("notes", { limit: 1 })).rejects.toThrow(/both "body" and "text"/u);
    });

    it("aborts a table rename when the source probe fails transiently, instead of creating the new table beside the old", async () => {
        expect.assertions(4);

        const old = open(before);
        const id = await old.insert("notes", { body: "kept", score: 1 });
        const flaky = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: failOnce((query, parameters) => query.includes('"notes"') || parameters.includes("notes")),
            schema: afterTable,
        });

        await expect(flaky.findMany("memos", { limit: 1 })).rejects.toThrow(/network connection lost/u);
        await expect(names("table")).resolves.toStrictEqual(["notes"]);

        // The next pass finds the old table still there and moves it: the rows were never split.
        await expect(open(afterTable).get("memos", id)).resolves.toMatchObject({ score: 1, text: "kept" });
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
    });

    it("aborts a column rename when the source probe fails transiently, instead of adding the new column empty", async () => {
        expect.assertions(4);

        const old = open(before);
        const id = await old.insert("notes", { body: "kept", score: 1 });
        const flaky = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: failOnce((query) => query.includes('"body"') && query.includes("LIMIT 0")),
            schema: afterColumn,
        });

        await expect(flaky.findMany("notes", { limit: 1 })).rejects.toThrow(/network connection lost/u);
        await expect(columnsOf("notes")).resolves.toStrictEqual(expect.arrayContaining(["body"]));

        await expect(open(afterColumn).get("notes", id)).resolves.toMatchObject({ score: 1, text: "kept" });
        await expect(columnsOf("notes")).resolves.not.toStrictEqual(expect.arrayContaining(["body"]));
    });

    it("does not read a failing ledger read as 'no ledger' when sweeping the old indexes", async () => {
        expect.assertions(3);

        await open(before).insert("notes", { body: "kept", score: 1 });
        await harness.exec.run(`ALTER TABLE "notes" RENAME TO "memos"`, []);

        const flaky = createSqlCtxDb({
            clock: () => 1,
            dialect,
            exec: failOnce((query, parameters) => query.includes("__lunora_framework_indexes") || parameters.includes("__lunora_framework_indexes")),
            schema: afterTable,
        });

        await expect(flaky.findMany("memos", { limit: 1 })).rejects.toThrow(/network connection lost/u);

        // The next pass finishes the sweep: no ledger row vouches for an index of the old name.
        await open(afterTable).findMany("memos", { limit: 1 });

        const ledger = await harness.exec.all(`SELECT name FROM "__lunora_framework_indexes" WHERE table_name = 'notes' COLLATE NOCASE`, []);

        expect(ledger).toHaveLength(0);
        await expect(names("index")).resolves.not.toStrictEqual(expect.arrayContaining([expect.stringMatching(/^notes_/u)]));
    });

    it("replays a changelog entry recorded before a table rename under the table's current name", async () => {
        expect.assertions(2);

        const replay = open(afterTable);
        const change: CdcChange = { doc: { _id: "a-1", body: "from the old log", score: 3 }, id: "a-1", op: "insert", seq: 1, table: "notes", ts: 1 };

        await applyCdcChanges(replay, [change], afterTable);

        await expect(replay.get("memos", "a-1")).resolves.toMatchObject({ score: 3, text: "from the old log" });
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
    });

    it("replays a changelog entry recorded before a column rename under the column's current name", async () => {
        expect.assertions(2);

        const replay = open(afterColumn);
        const change: CdcChange = { doc: { _id: "b-1", body: "from the old log", score: 3 }, id: "b-1", op: "insert", seq: 1, table: "notes", ts: 1 };

        await applyCdcChanges(replay, [change], afterColumn);

        await expect(replay.get("notes", "b-1")).resolves.toMatchObject({ text: "from the old log" });
        await expect(replay.get("notes", "b-1")).resolves.not.toHaveProperty("body");
    });

    it("finds a table whose stored name differs from the declared source only by ASCII case, as SQLite resolves identifiers", async () => {
        expect.assertions(3);

        await open(before).insert("notes", { body: "kept", score: 1 });
        // SQLite refuses a case-only rename in one step.
        await harness.exec.run(`ALTER TABLE "notes" RENAME TO "notes_moved"`, []);
        await harness.exec.run(`ALTER TABLE "notes_moved" RENAME TO "Notes"`, []);

        await expect(open(afterTable).findMany("memos", { limit: 10 })).resolves.toHaveProperty("page.length", 1);
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
        await expect(harness.exec.all(`SELECT 1 FROM "memos"`, [])).resolves.toHaveLength(1);
    });

    it("renames nothing and creates the table on a fresh database where the old name never existed", async () => {
        expect.assertions(2);

        await expect(open(afterTable).findMany("memos", { limit: 1 })).resolves.toHaveProperty("page.length", 0);
        await expect(names("table")).resolves.toStrictEqual(["memos"]);
    });
});
