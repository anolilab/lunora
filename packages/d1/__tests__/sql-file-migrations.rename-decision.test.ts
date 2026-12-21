import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { applySqlMigrationFiles } from "../src/sql-file-migrations";
import createSqliteDatabase from "./_helpers/sqlite-d1-database";

/**
 * One row per case of the rule that decides what a migration file does with a `RENAME` the worker may already have
 * performed (see `renameIsSkipped` in `sql-file-migrations.ts`): skip it, run it, or refuse the file. A refused file is
 * rolled back whole, tracking row included, so the same file is planned again by the next apply.
 *
 * Every row runs on the atomic D1 test binding, with a migration already recorded unless the row says otherwise.
 */
const destructive = (statement: string): string => `-- lunora:allow-destructive\n${statement}`;

const renameColumn = (from: string, to: string): string => destructive(`ALTER TABLE "t" RENAME COLUMN "${from}" TO "${to}";`);
const renameTable = (from: string, to: string): string => destructive(`ALTER TABLE "${from}" RENAME TO "${to}";`);
const addColumn = (table: string, column: string): string => `ALTER TABLE "${table}" ADD COLUMN "${column}" TEXT;`;
const dropColumn = (table: string, column: string): string => destructive(`ALTER TABLE "${table}" DROP COLUMN "${column}";`);
const createTable = (table: string, conditional = false): string => `CREATE TABLE ${conditional ? "IF NOT EXISTS " : ""}"${table}" ("_id" TEXT PRIMARY KEY);`;
const tableWith = (table: string, ...columns: string[]): string =>
    `CREATE TABLE "${table}" ("_id" TEXT PRIMARY KEY${columns.map((column) => `, "${column}" TEXT`).join("")})`;

type Outcome = "refuse" | "run" | "skip";

interface Row {
    /** The tables and their columns afterwards, for a run or a skip. */
    after: string[];
    /** What the database holds before the run, as DDL. */
    before: string[];
    /** The pending files, in order; the last one holds the rename. */
    files: string[][];
    name: string;
    outcome: Outcome;
    /** Whether a migration is already recorded: without one, a statement that writes or drops is refused outright. */
    record?: boolean;
}

const SEED = "seed(_id)";

const rows: Row[] = [
    // A column rename: (old present?, new present?) with nothing earlier in the file touching them.
    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[renameColumn("old", "new")]],
        name: "column: old absent, new present",
        outcome: "skip",
    },
    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "old")],
        files: [[renameColumn("old", "new")]],
        name: "column: old present, new absent",
        outcome: "run",
    },
    {
        after: [SEED, "t(_id,old,new)"],
        before: [tableWith("t", "old", "new")],
        files: [[renameColumn("old", "new")]],
        name: "column: both present",
        outcome: "refuse",
    },
    { after: [SEED, "t(_id)"], before: [tableWith("t")], files: [[renameColumn("old", "new")]], name: "column: both absent", outcome: "refuse" },

    // A column the file adds or drops moves the rename only when it is one of the rename's own two columns.
    {
        after: [SEED, "t(_id,new,extra)"],
        before: [tableWith("t", "new")],
        files: [[addColumn("t", "extra"), renameColumn("old", "new")]],
        name: "column: completed, the file adds an unrelated column",
        outcome: "skip",
    },
    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[addColumn("t", "new"), renameColumn("old", "new")]],
        name: "column: completed, the file's own addition of the target is itself skipped",
        outcome: "skip",
    },
    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[addColumn("t", "old"), renameColumn("old", "new")]],
        name: "column: completed, the file adds the source",
        outcome: "refuse",
    },
    {
        after: [SEED, "t(_id,old)"],
        before: [tableWith("t", "old")],
        files: [[addColumn("t", "new"), renameColumn("old", "new")]],
        name: "column: pending, the file adds the target",
        outcome: "refuse",
    },
    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "old", "legacy")],
        files: [[dropColumn("t", "legacy"), renameColumn("old", "new")]],
        name: "column: pending, the file drops an unrelated column",
        outcome: "run",
    },
    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "new", "legacy")],
        files: [[dropColumn("t", "legacy"), renameColumn("old", "new")]],
        name: "column: completed, the file drops an unrelated column",
        outcome: "skip",
    },

    // A table the file creates matters to the rename only when it is the rename's table.
    {
        after: [SEED, "other(_id)", "t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[createTable("other"), renameColumn("old", "new")]],
        name: "column: completed, the file creates an unrelated table",
        outcome: "skip",
    },
    {
        after: [SEED, "other(_id)", "t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[createTable("other", true), renameColumn("old", "new")]],
        name: "column: completed, the file conditionally creates an unrelated table",
        outcome: "skip",
    },

    {
        after: [SEED, "t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[createTable("t", true), renameColumn("old", "new")]],
        name: "column: completed, the file conditionally creates the table it renames in, which is there",
        outcome: "skip",
    },

    // A table rename: (old present?, new present?).
    {
        after: [SEED, "new_t(_id)"],
        before: [tableWith("new_t")],
        files: [[renameTable("old_t", "new_t")]],
        name: "table: old absent, new present",
        outcome: "skip",
    },
    {
        after: [SEED, "new_t(_id)"],
        before: [tableWith("old_t")],
        files: [[renameTable("old_t", "new_t")]],
        name: "table: old present, new absent",
        outcome: "run",
    },
    {
        after: [SEED, "new_t(_id)", "old_t(_id)"],
        before: [tableWith("old_t"), tableWith("new_t")],
        files: [[renameTable("old_t", "new_t")]],
        name: "table: both present",
        outcome: "refuse",
    },
    { after: [SEED], before: [], files: [[renameTable("old_t", "new_t")]], name: "table: both absent", outcome: "refuse" },
    {
        after: [SEED, "new_t(_id)", "other(_id)"],
        before: [tableWith("new_t")],
        files: [[createTable("other"), renameTable("old_t", "new_t")]],
        name: "table: completed, the file creates an unrelated table",
        outcome: "skip",
    },
    {
        after: [SEED, "new_t(_id)", "other(_id)"],
        before: [tableWith("new_t")],
        files: [[createTable("other", true), renameTable("old_t", "new_t")]],
        name: "table: completed, the file conditionally creates an unrelated table",
        outcome: "skip",
    },
    {
        after: [SEED, "new_t(_id)"],
        before: [tableWith("new_t")],
        files: [[createTable("new_t", true), renameTable("old_t", "new_t")]],
        name: "table: completed, the file conditionally creates the destination, which is there",
        outcome: "skip",
    },
    {
        after: [SEED, "new_t(_id)"],
        before: [tableWith("new_t")],
        files: [[createTable("old_t"), renameTable("old_t", "new_t")]],
        name: "table: completed, the file creates the source",
        outcome: "refuse",
    },
    {
        after: [SEED, "new_t(_id)"],
        before: [tableWith("new_t")],
        files: [[createTable("other"), createTable("old_t", true), renameTable("old_t", "new_t")]],
        name: "table: completed, the file conditionally creates the absent source",
        outcome: "refuse",
    },
    {
        after: [SEED, "new_t(_id)", "old_t(_id)"],
        before: [tableWith("old_t"), tableWith("new_t")],
        files: [[createTable("old_t", true), renameTable("old_t", "new_t")]],
        name: "table: both present, the conditional creation of the source is a no-op",
        outcome: "refuse",
    },
    {
        after: [SEED, "new_t(_id)", "staging(_id)"],
        before: [tableWith("new_t"), tableWith("staging")],
        files: [[renameTable("staging", "old_t"), renameTable("old_t", "new_t")]],
        name: "table: completed, the file first renames another table onto the source",
        outcome: "refuse",
    },
    {
        after: [SEED, "new_t(_id,extra)"],
        before: [tableWith("new_t")],
        files: [[addColumn("new_t", "extra"), renameTable("old_t", "new_t")]],
        name: "table: completed, the file adds a column to the destination",
        outcome: "skip",
    },
    {
        after: [SEED, "old_t(_id,text)"],
        before: [tableWith("old_t", "body")],
        files: [
            [
                `CREATE TABLE "old_t__rebuild" ("_id" TEXT PRIMARY KEY, "text" TEXT);`,
                `INSERT INTO "old_t__rebuild" ("_id", "text") SELECT "_id", "body" FROM "old_t";`,
                destructive(`DROP TABLE "old_t";`),
                renameTable("old_t__rebuild", "old_t"),
            ],
        ],
        name: "table: pending, the rename finishes a rebuild earlier in the file",
        outcome: "run",
    },

    // Earlier pending files count only for what they run, not for what they observe.
    {
        after: ["t(_id,new)"],
        before: [tableWith("t", "new")],
        files: [[addColumn("t", "new")], [renameColumn("old", "new")]],
        name: "files: completed, an earlier file's addition of the target is itself skipped, with no migration recorded",
        outcome: "skip",
        record: false,
    },
];

const snapshot = (sqlite: DatabaseSync): string[] =>
    (sqlite.prepare(String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\_\_%' ESCAPE '\'`).all() as { name: string }[])
        .map(({ name }) => {
            const columns = (sqlite.prepare(`PRAGMA table_info("${name}")`).all() as { name: string }[]).map((column) => column.name);

            return `${name}(${columns.join(",")})`;
        })
        .toSorted((a, b) => a.localeCompare(b));

const tracked = (sqlite: DatabaseSync): string[] =>
    (sqlite.prepare(`SELECT name FROM __lunora_sql_migrations ORDER BY name`).all() as { name: string }[]).map(({ name }) => name);

const isRename = (statement: string): boolean => /RENAME\s/iu.test(statement);

/** A database holding `before`, the pending files named `f1.sql`..., and an `apply` that confirms destructive statements. */
const prepare = async (row: Row) => {
    const sqlite = new DatabaseSync(":memory:");
    const database = createSqliteDatabase(sqlite);
    const pending = row.files.map((statements, index) => {
        return { name: `f${String(index + 1)}.sql`, sql: statements.join("\n") };
    });

    if (row.record !== false) {
        await applySqlMigrationFiles(database, [{ name: "seed.sql", sql: createTable("seed", true) }]);
    }

    for (const statement of row.before) {
        sqlite.exec(statement);
    }

    return {
        apply: () => applySqlMigrationFiles(database, pending, { confirmDestructive: true }),
        pending,
        sqlite,
        untouched: snapshot(sqlite),
    };
};

describe("what a migration file does with a RENAME the worker may already have performed", () => {
    it.each(rows.filter((row) => row.outcome === "refuse"))("$name -> refuse, rolled back whole", async (row) => {
        expect.assertions(3);

        const { apply, pending, sqlite, untouched } = await prepare(row);

        await expect(apply()).rejects.toThrow(/rolled back/u);
        expect(snapshot(sqlite)).toEqual(untouched);
        expect(tracked(sqlite)).not.toContain(pending.at(-1)?.name);

        sqlite.close();
    });

    it.each(rows.filter((row) => row.outcome !== "refuse"))("$name -> $outcome", async (row) => {
        expect.assertions(5);

        const { apply, pending, sqlite } = await prepare(row);
        const result = await apply();
        const last = result.files.at(-1);

        expect(last?.skipped.some((statement) => isRename(statement))).toBe(row.outcome === "skip");
        expect(last?.statements.some((statement) => isRename(statement))).toBe(row.outcome === "run");
        expect(snapshot(sqlite)).toEqual(row.after.toSorted((a, b) => a.localeCompare(b)));
        expect(tracked(sqlite)).toEqual(expect.arrayContaining(pending.map((file) => file.name)));

        // The same files again change nothing.
        const again = await apply();

        expect(again.files.map((file) => file.state)).toEqual(pending.map(() => "applied"));

        sqlite.close();
    });

    it("refuses a rename that must run when no migration is recorded, before changing anything", async () => {
        expect.assertions(2);

        const row: Row = { after: [], before: [tableWith("t", "old")], files: [[renameColumn("old", "new")]], name: "", outcome: "refuse", record: false };
        const { apply, sqlite, untouched } = await prepare(row);

        await expect(apply()).rejects.toThrow(/no SQL migration file is recorded/u);
        expect(snapshot(sqlite)).toEqual(untouched);

        sqlite.close();
    });

    it("plans a rename after an earlier pending file's addition of its source as one that runs", async () => {
        expect.assertions(2);

        const sqlite = new DatabaseSync(":memory:");
        const database = createSqliteDatabase(sqlite);

        await applySqlMigrationFiles(database, [{ name: "seed.sql", sql: createTable("seed", true) }]);
        sqlite.exec(tableWith("t", "new"));

        const plan = await applySqlMigrationFiles(
            database,
            [
                { name: "a.sql", sql: addColumn("t", "old") },
                { name: "b.sql", sql: renameColumn("old", "new") },
            ],
            { confirmDestructive: true, dryRun: true },
        );

        expect(plan.files[1]?.statements).toHaveLength(1);
        expect(plan.files[1]?.skipped).toEqual([]);

        sqlite.close();
    });
});
