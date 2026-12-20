import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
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

    it("refuses a table rename when both tables exist, and moves nothing", async () => {
        expect.assertions(2);

        await open(before).insert("notes", { body: "kept", score: 1 });
        await open(afterUndeclared).findMany("memos", { limit: 1 });

        await expect(open(afterTable).findMany("memos", { limit: 1 })).rejects.toThrow(/both "notes" and "memos"/u);
        await expect(names("table")).resolves.toStrictEqual(["memos", "notes"]);
    });

    it("refuses a column rename when the table holds both columns", async () => {
        expect.assertions(1);

        await open(before).insert("notes", { body: "kept", score: 1 });
        await harness.exec.run(`ALTER TABLE "notes" ADD COLUMN "text" TEXT`, []);

        await expect(open(afterColumn).findMany("notes", { limit: 1 })).rejects.toThrow(/both "body" and "text"/u);
    });
});
