import type { ColumnMetaLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { exportGlobalRows, importGlobalRows } from "../src/admin-export-import";
import { createD1CtxDb as createD1ContextDatabase, runD1GlobalTableMigrations } from "../src/d1-ctx-db";
import { listGlobalTables, readGlobalTablePage } from "../src/introspect";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

/**
 * A D1 writer holds one `.global()` database. A schema may spread its tables over several, so every scan the writer
 * makes (provisioning, listing, export) covers only the tables whose `shardMode.database` is the writer's own, and a
 * relation into a sibling database reads through `crossDatabaseReader`.
 */
const col = (kind: string, column: Partial<ColumnMetaLike> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...column } }, kind };
};

const schema: SchemaLike = {
    tables: {
        audit_log: { indexes: [], shape: { note: col("string") }, shardMode: { database: "audit", kind: "global" } },
        events: { indexes: [], shape: { name: col("string") }, shardMode: { kind: "root" } },
        users: {
            indexes: [],
            relationMap: { trail: { field: "trailId", kind: "one", references: "_id", table: "audit_log" } },
            shape: { name: col("string"), trailId: col("string", { notNull: false }) },
            shardMode: { kind: "global" },
        },
    },
};

type Harness = ReturnType<typeof createD1Exec>;

let primary: Harness;
let audit: Harness;

const tablesOf = async (harness: Harness): Promise<string[]> => {
    const rows = await harness.exec.all(String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\_\_%' ESCAPE '\' ORDER BY name`, []);

    return rows.map((row) => String(row["name"]));
};

describe("a d1 writer over one of several global databases", () => {
    beforeEach(() => {
        primary = createD1Exec();
        audit = createD1Exec();
    });

    afterEach(() => {
        primary.close();
        audit.close();
    });

    it("provisions only its own database's tables", async () => {
        expect.assertions(2);

        await runD1GlobalTableMigrations(primary.exec, schema);
        await runD1GlobalTableMigrations(audit.exec, schema, "audit");

        await expect(tablesOf(primary)).resolves.toStrictEqual(["users"]);
        await expect(tablesOf(audit)).resolves.toStrictEqual(["audit_log"]);
    });

    it("provisions lazily, on first use, only its own database's tables", async () => {
        expect.assertions(2);

        const auditWriter = createD1ContextDatabase({ database: "audit", exec: audit.exec, schema });
        const userWriter = createD1ContextDatabase({ exec: primary.exec, schema });

        await auditWriter.insert("audit_log", { note: "created" });
        await userWriter.insert("users", { name: "ada" });

        await expect(tablesOf(audit)).resolves.toStrictEqual(["audit_log"]);
        await expect(tablesOf(primary)).resolves.toStrictEqual(["users"]);
    });

    it("lists and exports only its own database's tables", async () => {
        expect.assertions(2);

        const auditWriter = createD1ContextDatabase({ database: "audit", exec: audit.exec, schema });

        await auditWriter.insert("audit_log", { note: "created" });

        const listed = await listGlobalTables(audit.exec, schema, "audit");

        expect(listed.map((table) => table.name)).toStrictEqual(["audit_log"]);

        const exported: string[] = [];

        for await (const row of exportGlobalRows(audit.exec, schema, { database: "audit" })) {
            exported.push(row.table);
        }

        expect(exported).toStrictEqual(["audit_log"]);
    });

    it("imports into the database its writer holds without being told which, and skips another database's tables", async () => {
        expect.assertions(2);

        const writer = createD1ContextDatabase({ database: "audit", exec: audit.exec, schema });
        const result = await importGlobalRows(writer, schema, {
            exec: audit.exec,
            rows: [
                { doc: { note: "kept" }, line: 1, table: "audit_log" },
                { doc: { name: "ada" }, line: 2, table: "users" },
            ],
        });

        expect(result.inserted).toStrictEqual({ audit_log: 1 });
        await expect(tablesOf(audit)).resolves.toStrictEqual(["audit_log"]);
    });

    it("answers a by-id read of a table in a sibling database as absent, without creating it", async () => {
        expect.assertions(2);

        const writer = createD1ContextDatabase({ exec: primary.exec, schema });

        await expect(writer.get("audit_log", "any-id")).resolves.toBeNull();
        await expect(tablesOf(primary)).resolves.not.toContain("audit_log");
    });

    it("treats a physical table that shares a name with a sibling database's schema table as external", async () => {
        expect.assertions(1);

        // `users` is a default-database schema table, but in the audit database it is a foreign table: its
        // sensitive columns must still be redacted, as they are for any table the schema does not own there.
        audit.ddl(`CREATE TABLE "users" ("id" TEXT PRIMARY KEY, "password_hash" TEXT)`);
        audit.ddl(`INSERT INTO "users" ("id", "password_hash") VALUES ('u1', 'secret')`);

        const page = await readGlobalTablePage(audit.exec, schema, { database: "audit", table: "users" });

        expect(page.rows[0]).toMatchObject({ id: "u1", password_hash: "•••" });
    });

    it("loads a relation into a sibling database through the injected crossDatabaseReader", async () => {
        expect.assertions(2);

        const reads: string[] = [];
        const writer = createD1ContextDatabase({
            crossDatabaseReader: async (table) => {
                reads.push(table);

                return { continueCursor: null, isDone: true, page: [{ _id: "t1", note: "from the audit database" }] };
            },
            exec: primary.exec,
            schema,
        });

        await writer.insert("users", { _id: "u1", name: "ada", trailId: "t1" }, { allowExplicitId: true });

        const { page } = await writer.findMany("users", { with: { trail: true } });

        expect(reads).toStrictEqual(["audit_log"]);
        expect(page[0]).toMatchObject({ _id: "u1", trail: { _id: "t1", note: "from the audit database" } });
    });

    it("refuses a relation count across databases, which one SQL statement cannot make", async () => {
        expect.assertions(1);

        const schemaWithMany: SchemaLike = {
            tables: {
                ...schema.tables,
                users: { ...schema.tables["users"]!, relationMap: { trails: { field: "userId", kind: "many", references: "_id", table: "audit_log" } } },
            },
        };
        const writer = createD1ContextDatabase({ exec: primary.exec, schema: schemaWithMany });

        await writer.insert("users", { _id: "u1", name: "ada" }, { allowExplicitId: true });

        await expect(writer.findMany("users", { with: { _count: { trails: true } } })).rejects.toMatchObject({ code: "CROSS_DATABASE_UNSUPPORTED" });
    });

    it("refuses to load a relation into a sibling database when no reader is wired", async () => {
        expect.assertions(1);

        const writer = createD1ContextDatabase({ exec: primary.exec, schema });

        await writer.insert("users", { _id: "u1", name: "ada", trailId: "t1" }, { allowExplicitId: true });

        await expect(writer.findMany("users", { with: { trail: true } })).rejects.toThrow(/cross-database relation/u);
    });

    it("refuses an insert into a table of a sibling database, which a trigger handed this raw writer could otherwise reach", async () => {
        expect.assertions(2);

        const writer = createD1ContextDatabase({ exec: primary.exec, schema });

        await expect(writer.insert("audit_log", { note: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(tablesOf(primary)).resolves.not.toContain("audit_log");
    });

    it("refuses a batched insert and a list read of a table of a sibling database too", async () => {
        expect.assertions(3);

        const writer = createD1ContextDatabase({ exec: primary.exec, schema });

        await expect(writer.insertMany?.("audit_log", [{ note: "x" }])).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(writer.findMany("audit_log")).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(tablesOf(primary)).resolves.not.toContain("audit_log");
    });

    describe("a table that never named a shard mode", () => {
        // Such a schema predates `.global()`, and its tables count as the default database's.
        const legacySchema: SchemaLike = {
            tables: {
                audit_log: {
                    indexes: [],
                    relationMap: { owner: { field: "ownerId", kind: "one", references: "_id", table: "legacy_owner" } },
                    shape: { note: col("string"), ownerId: col("string", { notNull: false }) },
                    shardMode: { database: "audit", kind: "global" },
                },
                legacy_owner: { indexes: [], shape: { name: col("string") } },
            },
        };

        it("is read through the cross-database reader by a named database's writer, not on its own connection", async () => {
            expect.assertions(2);

            const reads: string[] = [];
            const writer = createD1ContextDatabase({
                crossDatabaseReader: async (table) => {
                    reads.push(table);

                    return { continueCursor: null, isDone: true, page: [{ _id: "o1", name: "from the default database" }] };
                },
                database: "audit",
                exec: audit.exec,
                schema: legacySchema,
            });

            await writer.insert("audit_log", { _id: "l1", note: "x", ownerId: "o1" }, { allowExplicitId: true });

            const { page } = await writer.findMany("audit_log", { with: { owner: true } });

            expect(reads).toStrictEqual(["legacy_owner"]);
            expect(page[0]).toMatchObject({ owner: { name: "from the default database" } });
        });
    });

    it("refuses a relation count into a sibling database before it queries this connection", async () => {
        expect.assertions(2);

        const schemaWithMany: SchemaLike = {
            tables: {
                ...schema.tables,
                users: { ...schema.tables["users"]!, relationMap: { trails: { field: "userId", kind: "many", references: "_id", table: "audit_log" } } },
            },
        };
        const writer = createD1ContextDatabase({ exec: primary.exec, schema: schemaWithMany });

        await writer.insert("users", { _id: "u1", name: "ada" }, { allowExplicitId: true });

        await expect(writer.findMany("users", { with: { _count: { trails: true } } })).rejects.toThrow(/another database/u);
        await expect(tablesOf(primary)).resolves.not.toContain("audit_log");
    });

    it("refuses that count the same way when the parent page is empty", async () => {
        expect.assertions(1);

        const schemaWithMany: SchemaLike = {
            tables: {
                ...schema.tables,
                users: { ...schema.tables["users"]!, relationMap: { trails: { field: "userId", kind: "many", references: "_id", table: "audit_log" } } },
            },
        };
        const writer = createD1ContextDatabase({ exec: primary.exec, schema: schemaWithMany });

        // No user row exists, so nothing would have reached the grouped counter without the up-front check.
        await expect(writer.findMany("users", { with: { _count: { trails: true } } })).rejects.toThrow(/another database/u);
    });

    it("refuses a by-id delete of a table in a sibling database instead of reporting success", async () => {
        expect.assertions(3);

        const writer = createD1ContextDatabase({ exec: primary.exec, schema });

        await expect(writer.delete("audit_log", "any-id")).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(writer.deleteMany?.("audit_log", ["a", "b"])).rejects.toMatchObject({ code: "BAD_REQUEST" });
        // A shard-local table holds no row here, which stays a no-op.
        await expect(writer.delete("events", "any-id")).resolves.toBeUndefined();
    });

    it("refuses a delete whose onDelete chain reaches a sibling database before any holder row is removed", async () => {
        expect.assertions(4);

        // users <- profiles (this database, cascade) <- notes (the audit database, cascade): the sibling holder is two levels
        // down, where the first level's hard cascade would already have run before the second refused.
        const chainSchema: SchemaLike = {
            tables: {
                notes: {
                    indexes: [],
                    relationMap: { profile: { field: "profileId", kind: "one", onDelete: "cascade", references: "_id", table: "profiles" } },
                    shape: { profileId: col("string"), text: col("string") },
                    shardMode: { database: "audit", kind: "global" },
                },
                profiles: {
                    indexes: [],
                    relationMap: { user: { field: "userId", kind: "one", onDelete: "cascade", references: "_id", table: "users" } },
                    shape: { userId: col("string") },
                    shardMode: { kind: "global" },
                },
                users: { indexes: [], shape: { name: col("string") }, shardMode: { kind: "global" } },
            },
        };
        const writer = createD1ContextDatabase({ exec: primary.exec, schema: chainSchema });

        await writer.insert("users", { _id: "u1", name: "ada" }, { allowExplicitId: true });
        await writer.insert("profiles", { _id: "p1", userId: "u1" }, { allowExplicitId: true });

        await expect(writer.delete("users", "u1")).rejects.toMatchObject({ code: "CROSS_DATABASE_UNSUPPORTED" });
        await expect(writer.get("users", "u1")).resolves.toMatchObject({ _id: "u1" });
        await expect(writer.get("profiles", "p1")).resolves.toMatchObject({ _id: "p1" });
        // An explicit `skipOnDelete` opts out of every action, so there is no chain to refuse.
        await expect(writer.delete("users", "u1", { skipOnDelete: true })).resolves.toBeUndefined();
    });

    it("hands a sibling-database relation read its page bounds", async () => {
        expect.assertions(1);

        const schemaWithMany: SchemaLike = {
            tables: {
                ...schema.tables,
                users: { ...schema.tables["users"]!, relationMap: { trails: { field: "userId", kind: "many", references: "_id", table: "audit_log" } } },
            },
        };
        const limits: (number | undefined)[] = [];
        const writer = createD1ContextDatabase({
            crossDatabaseReader: async (_table, args) => {
                limits.push(args.limit);

                return { continueCursor: null, isDone: true, page: [] };
            },
            exec: primary.exec,
            schema: schemaWithMany,
        });

        await writer.insert("users", { _id: "u1", name: "ada" }, { allowExplicitId: true });
        await writer.findMany("users", { with: { trails: { limit: 2 } } });

        expect(limits.some((limit) => typeof limit === "number")).toBe(true);
    });
});
