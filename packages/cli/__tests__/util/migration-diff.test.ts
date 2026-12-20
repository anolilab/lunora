import { DatabaseSync } from "node:sqlite";

import type { D1DatabaseLike, D1PreparedStatementLike } from "@lunora/d1";
import { ALLOW_DESTRUCTIVE_MARKER, MigrationRunner } from "@lunora/d1";
import { describe, expect, it } from "vitest";

import type { SchemaSnapshot } from "../../src/util/migration-diff";
import {
    diffSnapshots,
    renderAddColumn,
    renderCreateIndex,
    renderCreateTable,
    renderDropIndex,
    renderDropTable,
    renderMigrationFile,
    validatorKindToSqlType,
} from "../../src/util/migration-diff";

const snapshot = (tables: SchemaSnapshot["tables"]): SchemaSnapshot => {
    return { tables, version: 1 };
};

describe("validatorKindToSqlType", () => {
    it("maps boolean to INTEGER", () => {
        expect.assertions(1);

        expect(validatorKindToSqlType("boolean")).toBe("INTEGER");
    });

    it("maps number/timestamp/date to REAL (matching the @lunora/d1 dialect)", () => {
        expect.assertions(3);

        expect(validatorKindToSqlType("number")).toBe("REAL");
        expect(validatorKindToSqlType("timestamp")).toBe("REAL");
        expect(validatorKindToSqlType("date")).toBe("REAL");
    });

    it("maps bytes to BLOB", () => {
        expect.assertions(1);

        expect(validatorKindToSqlType("bytes")).toBe("BLOB");
    });

    it("maps string/id/literal/bigint to TEXT (bigint is serialized as a decimal string)", () => {
        expect.assertions(4);

        expect(validatorKindToSqlType("string")).toBe("TEXT");
        expect(validatorKindToSqlType("id")).toBe("TEXT");
        expect(validatorKindToSqlType("literal")).toBe("TEXT");
        expect(validatorKindToSqlType("bigint")).toBe("TEXT");
    });

    it("falls back to TEXT for compound kinds", () => {
        expect.assertions(3);

        expect(validatorKindToSqlType("object")).toBe("TEXT");
        expect(validatorKindToSqlType("array")).toBe("TEXT");
        expect(validatorKindToSqlType("union")).toBe("TEXT");
    });
});

describe("sQL renderers", () => {
    it("renderCreateTable emits the `id` + `_creationTime` framework columns + fields", () => {
        expect.assertions(7);

        const sql = renderCreateTable({
            columns: {
                age: { nullable: true, sqlType: "REAL" },
                email: { nullable: false, sqlType: "TEXT" },
            },
            indexes: {},
            name: "users",
        });

        expect(sql).toContain('CREATE TABLE IF NOT EXISTS "users"');
        // Physical framework columns the @lunora/d1 runtime reads/writes.
        expect(sql).toContain('"id" TEXT PRIMARY KEY');
        expect(sql).toContain('"_creationTime" REAL NOT NULL');
        expect(sql).toContain('"email" TEXT NOT NULL');
        expect(sql).toContain('"age" REAL');
        expect(sql).not.toMatch(/"age"\s+REAL\s+NOT NULL/u);
        expect(sql.trim().endsWith(";")).toBe(true);
    });

    it("renderAddColumn produces ALTER TABLE", () => {
        expect.assertions(1);

        const sql = renderAddColumn("users", "nickname", { nullable: true, sqlType: "TEXT" });

        expect(sql).toBe('ALTER TABLE "users" ADD COLUMN "nickname" TEXT;');
    });

    it("renderAddColumn adds a required column as nullable, since SQLite rejects NOT NULL on a populated table", () => {
        expect.assertions(1);

        expect(renderAddColumn("users", "updatedAt", { nullable: false, sqlType: "REAL" })).toBe(
            [
                'ALTER TABLE "users" ADD COLUMN "updatedAt" REAL;',
                '-- "users"."updatedAt" is required, so rows written before it read NULL. Backfill them:',
                '-- UPDATE "users" SET "updatedAt" = <value> WHERE "updatedAt" IS NULL;',
            ].join("\n"),
        );
    });

    it("renderDropTable emits DROP TABLE IF EXISTS", () => {
        expect.assertions(1);

        expect(renderDropTable("users")).toBe('-- lunora:allow-destructive\nDROP TABLE IF EXISTS "users";');
    });

    it("renderCreateIndex emits a `<table>_<name>` index over the physical columns", () => {
        expect.assertions(1);

        const sql = renderCreateIndex("users", { fields: ["email"], name: "by_email", unique: true });

        expect(sql).toBe('CREATE UNIQUE INDEX IF NOT EXISTS "users_by_email" ON "users" ("email");');
    });

    it("renderCreateIndex maps `_id`/`_creationTime` index fields to their physical columns", () => {
        expect.assertions(1);

        const sql = renderCreateIndex("posts", { fields: ["_creationTime"], name: "by_created", unique: false });

        expect(sql).toBe('CREATE INDEX IF NOT EXISTS "posts_by_created" ON "posts" ("_creationTime");');
    });

    it("renderDropIndex emits DROP INDEX IF EXISTS for the physical index name", () => {
        expect.assertions(1);

        expect(renderDropIndex("users", "by_email")).toBe('-- lunora:allow-destructive\nDROP INDEX IF EXISTS "users_by_email";');
    });
});

/** A D1 binding that accepts every statement and records none: enough to reach the runner's own checks. */
const acceptingDatabase = (): D1DatabaseLike => {
    const prepare = (): D1PreparedStatementLike => {
        const statement: D1PreparedStatementLike = {
            all: async () => {
                return { results: [], success: true };
            },
            bind: () => statement,
            first: async () => null,
            raw: async () => [],
            run: async () => {
                return { success: true };
            },
        };

        return statement;
    };

    return {
        batch: async () => [],
        prepare,
        withSession: () => {
            return { getBookmark: () => null, prepare };
        },
    };
};

/** Whether a chunk of SQL holds anything but comments and whitespace. */
const hasStatement = (chunk: string): boolean =>
    chunk
        .split("\n")
        .map((line) => line.trim())
        .some((line) => line !== "" && !line.startsWith("--"));

describe("generated destructive statements", () => {
    it("keep the MigrationRunner opt-in with each DROP when the file is split at `;`", async () => {
        expect.assertions(3);

        const previous = snapshot({
            sessions: { columns: { token: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "sessions" },
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" } },
                indexes: { by_email: { fields: ["email"], name: "by_email", unique: false } },
                name: "users",
            },
        });
        const next = snapshot({
            posts: {
                columns: { author: { nullable: false, sqlType: "TEXT" } },
                indexes: { by_author: { fields: ["author"], name: "by_author", unique: false } },
                name: "posts",
            },
            users: { columns: { email: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });
        const chunks = renderMigrationFile("split", diffSnapshots(previous, next), "2024-01-01T00:00:00.000Z")
            .split(";")
            .filter((chunk) => hasStatement(chunk));
        const isDrop = (chunk: string): boolean => /^DROP /mu.test(chunk);

        expect(chunks.filter((chunk) => isDrop(chunk)).every((chunk) => chunk.includes(ALLOW_DESTRUCTIVE_MARKER))).toBe(true);
        // A marker left after a `;` would land on the statement that follows and confirm it instead.
        expect(chunks.filter((chunk) => !isDrop(chunk)).some((chunk) => chunk.includes(ALLOW_DESTRUCTIVE_MARKER))).toBe(false);

        const result = await new MigrationRunner(
            acceptingDatabase(),
            chunks.map((chunk, index) => {
                return { name: `split_${String(index)}`, sql: chunk, version: index + 1 };
            }),
        ).run();

        expect(result.applied).toHaveLength(4);
    });
});

describe("diffSnapshots", () => {
    it("cREATE TABLE when a table appears", () => {
        expect.assertions(5);

        const previous = snapshot({});
        const next = snapshot({
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" } },
                indexes: {},
                name: "users",
            },
        });

        const diff = diffSnapshots(previous, next);

        expect(diff.empty).toBe(false);
        expect(diff.entries).toHaveLength(1);
        expect(diff.entries[0]?.kind).toBe("createTable");
        expect(diff.entries[0]?.sql).toContain("CREATE TABLE IF NOT EXISTS");
        expect(diff.unsupported).toHaveLength(0);
    });

    it("cREATE TABLE includes its CREATE INDEX statements", () => {
        expect.assertions(4);

        const previous = snapshot({});
        const next = snapshot({
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" } },
                indexes: {
                    by_email: { fields: ["email"], name: "by_email", unique: true },
                },
                name: "users",
            },
        });

        const diff = diffSnapshots(previous, next);

        expect(diff.entries).toHaveLength(2);
        expect(diff.entries[0]?.kind).toBe("createTable");
        expect(diff.entries[1]?.kind).toBe("createIndex");
        expect(diff.entries[1]?.sql).toContain("by_email");
    });

    it("dROP TABLE when a table is removed", () => {
        expect.assertions(3);

        const previous = snapshot({
            users: { columns: {}, indexes: {}, name: "users" },
        });
        const next = snapshot({});

        const diff = diffSnapshots(previous, next);

        expect(diff.entries).toHaveLength(1);
        expect(diff.entries[0]?.kind).toBe("dropTable");
        expect(diff.entries[0]?.sql).toBe('-- lunora:allow-destructive\nDROP TABLE IF EXISTS "users";');
    });

    it("aDD COLUMN when a column appears on an existing table", () => {
        expect.assertions(3);

        const previous = snapshot({
            users: { columns: { email: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });
        const next = snapshot({
            users: {
                columns: {
                    email: { nullable: false, sqlType: "TEXT" },
                    nickname: { nullable: true, sqlType: "TEXT" },
                },
                indexes: {},
                name: "users",
            },
        });

        const diff = diffSnapshots(previous, next);

        expect(diff.entries).toHaveLength(1);
        expect(diff.entries[0]?.kind).toBe("addColumn");
        expect(diff.entries[0]?.sql).toContain('ADD COLUMN "nickname" TEXT');
    });

    it("cREATE INDEX / DROP INDEX on column-stable tables", () => {
        expect.hasAssertions();

        const previous = snapshot({
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" } },
                indexes: { by_email_old: { fields: ["email"], name: "by_email_old", unique: false } },
                name: "users",
            },
        });
        const next = snapshot({
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" } },
                indexes: { by_email: { fields: ["email"], name: "by_email", unique: false } },
                name: "users",
            },
        });

        const diff = diffSnapshots(previous, next);
        const kinds = diff.entries.map((entry) => entry.kind);

        expect(kinds).toEqual(expect.arrayContaining(["createIndex", "dropIndex"]));
    });

    it("dROP COLUMN is unsupported", () => {
        expect.assertions(4);

        const previous = snapshot({
            users: {
                columns: {
                    email: { nullable: false, sqlType: "TEXT" },
                    legacyColumn: { nullable: true, sqlType: "TEXT" },
                },
                indexes: {},
                name: "users",
            },
        });
        const next = snapshot({
            users: { columns: { email: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });

        const diff = diffSnapshots(previous, next);

        expect(diff.entries).toHaveLength(0);
        expect(diff.unsupported.length).toBeGreaterThan(0);
        expect(diff.unsupported[0]?.kind).toBe("dropColumn");
        expect(diff.unsupported[0]?.summary).toMatch(/legacyColumn/u);
    });

    it("column type change is unsupported", () => {
        expect.assertions(3);

        const previous = snapshot({
            users: { columns: { age: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });
        const next = snapshot({
            users: { columns: { age: { nullable: false, sqlType: "INTEGER" } }, indexes: {}, name: "users" },
        });

        const diff = diffSnapshots(previous, next);

        expect(diff.entries).toHaveLength(0);
        expect(diff.unsupported).toHaveLength(1);
        expect(diff.unsupported[0]?.kind).toBe("columnTypeChange");
    });

    it("does not ask for manual SQL when only a column's validation bound changed", () => {
        expect.assertions(2);

        const column = (refined: boolean): SchemaSnapshot["tables"][string]["columns"][string] => {
            return {
                field: refined
                    ? { kind: "number", nullable: false, optional: false, refined: true, unique: false }
                    : { kind: "number", nullable: false, optional: false, unique: false },
                nullable: false,
                sqlType: "REAL",
            };
        };
        const previous = snapshot({ sessions: { columns: { amount: column(false) }, indexes: {}, name: "sessions" } });
        const next = snapshot({ sessions: { columns: { amount: column(true) }, indexes: {}, name: "sessions" } });

        // A `.min()` changes no column; the deploy gate reports what it means for stored values.
        const diff = diffSnapshots(previous, next);

        expect(diff.unsupported).toStrictEqual([]);
        expect(diff.empty).toBe(true);
    });

    it("empty diff when snapshots are identical", () => {
        expect.assertions(3);

        const equal = snapshot({
            users: { columns: { email: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });

        const diff = diffSnapshots(equal, equal);

        expect(diff.empty).toBe(true);
        expect(diff.entries).toHaveLength(0);
        expect(diff.unsupported).toHaveLength(0);
    });

    it("treats missing previous snapshot as initial migration", () => {
        expect.assertions(2);

        const next = snapshot({
            users: { columns: { email: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });

        const diff = diffSnapshots(undefined, next);

        expect(diff.entries).toHaveLength(1);
        expect(diff.entries[0]?.kind).toBe("createTable");
    });
});

describe("renderMigrationFile", () => {
    it("includes per-entry SQL + comments and a header", () => {
        expect.assertions(3);

        const next = snapshot({
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" } },
                indexes: {},
                name: "users",
            },
        });

        const diff = diffSnapshots(undefined, next);
        const body = renderMigrationFile("init", diff, "2024-01-01T00:00:00.000Z");

        expect(body).toContain("Lunora migration: init");
        expect(body).toContain("2024-01-01T00:00:00.000Z");
        expect(body).toContain('CREATE TABLE IF NOT EXISTS "users"');
    });

    it("appends a manual-SQL comment block for unsupported deltas", () => {
        expect.assertions(2);

        const previous = snapshot({
            users: {
                columns: { email: { nullable: false, sqlType: "TEXT" }, legacy: { nullable: true, sqlType: "TEXT" } },
                indexes: {},
                name: "users",
            },
        });
        const next = snapshot({
            users: { columns: { email: { nullable: false, sqlType: "TEXT" } }, indexes: {}, name: "users" },
        });

        const diff = diffSnapshots(previous, next);
        const body = renderMigrationFile("drop_legacy", diff, "2024-01-01T00:00:00.000Z");

        expect(body).toContain("NOT auto-generated");
        expect(body).toContain("legacy");
    });
});

describe("declared renames", () => {
    const text = { nullable: false, sqlType: "TEXT" } as const;
    const usersBefore = snapshot({
        users: { columns: { email: text, name: text }, indexes: { by_email: { fields: ["email"], name: "by_email", unique: false } }, name: "users" },
    });

    it("renames a column in place when the schema declares the old name", () => {
        expect.assertions(4);

        const next = snapshot({
            users: {
                columns: { mail: { ...text, renamedFrom: "email" }, name: text },
                indexes: { by_email: { fields: ["mail"], name: "by_email", unique: false } },
                name: "users",
            },
        });
        const diff = diffSnapshots(usersBefore, next);

        expect(diff.entries.map((entry) => entry.kind)).toStrictEqual(["renameColumn"]);
        expect(diff.entries[0]?.sql).toBe(`${ALLOW_DESTRUCTIVE_MARKER}\nALTER TABLE "users" RENAME COLUMN "email" TO "mail";`);
        // SQLite rewrites the index over the renamed column itself, so it is the same index, not a changed one.
        expect(diff.unsupported).toStrictEqual([]);
        expect(renderMigrationFile("rename", diff, "2024-01-01T00:00:00.000Z")).not.toContain("DROP COLUMN");
    });

    it("never pairs a removed name with an added one on its own: no declaration is a drop plus an add", () => {
        expect.assertions(3);

        const next = snapshot({
            users: { columns: { mail: text, name: text }, indexes: {}, name: "users" },
        });
        const diff = diffSnapshots(usersBefore, next);

        expect(diff.entries.map((entry) => entry.kind)).not.toContain("renameColumn");
        expect(diff.entries.map((entry) => entry.kind)).toContain("addColumn");
        expect(diff.unsupported.map((entry) => entry.kind)).toContain("dropColumn");
    });

    it("ignores a hint whose old name the previous snapshot never held", () => {
        expect.assertions(2);

        const next = snapshot({
            users: { columns: { email: text, mail: { ...text, renamedFrom: "ghost" }, name: text }, indexes: usersBefore.tables.users!.indexes, name: "users" },
        });
        const diff = diffSnapshots(usersBefore, next);

        expect(diff.entries.map((entry) => entry.kind)).toStrictEqual(["addColumn"]);
        expect(diff.unsupported).toStrictEqual([]);
    });

    it("ignores a hint left in the schema after the rename ran", () => {
        expect.assertions(1);

        const renamed = snapshot({
            users: { columns: { mail: { ...text, renamedFrom: "email" }, name: text }, indexes: {}, name: "users" },
        });

        expect(diffSnapshots(renamed, renamed).empty).toBe(true);
    });

    it("refuses a rename onto a column the previous snapshot already holds", () => {
        expect.assertions(1);

        const next = snapshot({
            users: { columns: { name: { ...text, renamedFrom: "email" } }, indexes: {}, name: "users" },
        });

        expect(() => diffSnapshots(usersBefore, next)).toThrow(/both "email" and "name"/u);
    });

    it("renames a table in place and re-creates its indexes under the new name", () => {
        expect.assertions(3);

        const next = snapshot({
            accounts: {
                columns: { email: text, name: text },
                indexes: { by_email: { fields: ["email"], name: "by_email", unique: false } },
                name: "accounts",
                renamedFrom: "users",
            },
        });
        const diff = diffSnapshots(usersBefore, next);

        expect(diff.entries.map((entry) => entry.kind)).toStrictEqual(["renameTable", "dropIndex", "createIndex"]);
        expect(diff.entries[0]?.sql).toBe(`${ALLOW_DESTRUCTIVE_MARKER}\nALTER TABLE "users" RENAME TO "accounts";`);
        // No drop and no create of the table itself: that is the data-losing reading.
        expect(diff.entries.map((entry) => entry.kind)).not.toContain("dropTable");
    });

    it("keeps a renamed-away table a drop plus a create when nothing declares the rename", () => {
        expect.assertions(1);

        const next = snapshot({ accounts: { columns: { email: text, name: text }, indexes: {}, name: "accounts" } });

        expect(diffSnapshots(usersBefore, next).entries.map((entry) => entry.kind)).toStrictEqual(["createTable", "dropTable"]);
    });

    it("orders the table rename before the column rename and the index re-creation that name the new column", () => {
        expect.assertions(1);

        const next = snapshot({
            accounts: {
                columns: { mail: { ...text, renamedFrom: "email" }, name: text },
                indexes: { by_email: { fields: ["mail"], name: "by_email", unique: false } },
                name: "accounts",
                renamedFrom: "users",
            },
        });

        expect(diffSnapshots(usersBefore, next).entries.map((entry) => entry.kind)).toStrictEqual(["renameTable", "renameColumn", "dropIndex", "createIndex"]);
    });

    it("keeps every row and the index when the generated SQL runs against a real database", () => {
        expect.assertions(4);

        const database = new DatabaseSync(":memory:");
        const run = (statement: string): void => {
            database.prepare(statement).run();
        };
        const next = snapshot({
            accounts: {
                columns: { mail: { ...text, renamedFrom: "email" }, name: text },
                indexes: { by_email: { fields: ["mail"], name: "by_email", unique: false } },
                name: "accounts",
                renamedFrom: "users",
            },
        });

        run(renderCreateTable(usersBefore.tables.users!));
        run(renderCreateIndex("users", usersBefore.tables.users!.indexes.by_email!));
        database.prepare(`INSERT INTO "users" ("id", "_creationTime", "email", "name") VALUES (?, ?, ?, ?)`).run("u1", 1, "a@example.com", "Ada");

        for (const entry of diffSnapshots(usersBefore, next).entries) {
            run(entry.sql);
        }

        const tables = database.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[];
        const indexes = database.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'accounts' AND sql IS NOT NULL`).all() as {
            name: string;
            sql: string;
        }[];

        expect(tables.map((row) => row.name)).toStrictEqual(["accounts"]);
        expect(
            database
                .prepare(`SELECT "id", "mail", "name" FROM "accounts"`)
                .all()
                .map((row) => {
                    return { ...row };
                }),
        ).toStrictEqual([{ id: "u1", mail: "a@example.com", name: "Ada" }]);
        expect(indexes.map((row) => row.name)).toStrictEqual(["accounts_by_email"]);
        expect(indexes[0]?.sql).toContain('"mail"');

        database.close();
    });
});
