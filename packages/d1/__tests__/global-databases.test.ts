import type { ColumnMetaLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createD1CtxDb } from "../src/d1-ctx-db";
import {
    assertDistinctGlobalBindings,
    createCrossDatabaseReader,
    createRoutedGlobalExporter,
    createRoutedGlobalImporter,
    createRoutedGlobalImportStaging,
    createRoutedGlobalIntrospector,
    refuseGlobalPlane,
} from "../src/global-databases";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

const col = (kind: string, column: Partial<ColumnMetaLike> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...column } }, kind };
};

/** `users` live in the default database; `audit_log` and its `audit_note` rows in the one named `audit`. */
const schema: SchemaLike = {
    tables: {
        audit_log: {
            indexes: [],
            relationMap: { notes: { field: "logId", kind: "many", references: "_id", table: "audit_note" } },
            shape: { action: col("string") },
            shardMode: { database: "audit", kind: "global" },
        },
        audit_note: { indexes: [], shape: { logId: col("string"), visible: col("boolean") }, shardMode: { database: "audit", kind: "global" } },
        events: { indexes: [], shape: { name: col("string") }, shardMode: { kind: "root" } },
        users: { indexes: [], shape: { name: col("string") }, shardMode: { kind: "global" } },
    },
};

type Harness = ReturnType<typeof createD1Exec>;

let primary: Harness;
let audit: Harness;

const tablesOf = async (harness: Harness): Promise<string[]> => {
    const rows = await harness.exec.all(String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\_\_%' ESCAPE '\' ORDER BY name`, []);

    return rows.map((row) => String(row["name"]));
};

const execs = () => {
    return { audit: audit.exec, default: primary.exec };
};

describe("routed global admin planes", () => {
    beforeEach(() => {
        primary = createD1Exec();
        audit = createD1Exec();
    });

    afterEach(() => {
        primary.close();
        audit.close();
    });

    it("imports each row into the database its table lives in, and adds the results up", async () => {
        expect.assertions(3);

        const result = await createRoutedGlobalImporter(
            schema,
            execs(),
            false,
        )({
            rows: [
                { doc: { name: "ada" }, line: 1, table: "users" },
                { doc: { action: "login" }, line: 2, table: "audit_log" },
                { doc: { name: "grace" }, line: 3, table: "users" },
            ],
        });

        expect(result.inserted).toStrictEqual({ audit_log: 1, users: 2 });
        await expect(tablesOf(primary)).resolves.toStrictEqual(["users"]);
        await expect(tablesOf(audit)).resolves.toStrictEqual(["audit_log", "audit_note"]);
    });

    it("keeps a change log in the default database only, even when the plane records one", async () => {
        expect.assertions(2);

        await createRoutedGlobalImporter(
            schema,
            execs(),
            true,
        )({
            rows: [
                { doc: { name: "ada" }, line: 1, table: "users" },
                { doc: { action: "login" }, line: 2, table: "audit_log" },
            ],
        });

        const logTables = async (harness: Harness): Promise<string[]> => {
            const rows = await harness.exec.all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%cdc%'`, []);

            return rows.map((row) => String(row["name"]));
        };

        await expect(logTables(primary)).resolves.not.toHaveLength(0);
        await expect(logTables(audit)).resolves.toStrictEqual([]);
    });

    it("exports every database, the default one first", async () => {
        expect.assertions(1);

        await createRoutedGlobalImporter(
            schema,
            execs(),
            false,
        )({
            rows: [
                { doc: { action: "login" }, line: 1, table: "audit_log" },
                { doc: { name: "ada" }, line: 2, table: "users" },
            ],
        });

        const tables: string[] = [];

        for await (const row of createRoutedGlobalExporter(schema, execs())({ tables: [] })) {
            tables.push(row.table);
        }

        expect(tables).toStrictEqual(["users", "audit_log"]);
    });

    it("lists the tables of every database tagged with their own, and reads a page from the table's database", async () => {
        expect.assertions(3);

        await createRoutedGlobalImporter(schema, execs(), false)({ rows: [{ doc: { action: "login" }, line: 1, table: "audit_log" }] });

        const introspector = createRoutedGlobalIntrospector(schema, execs());
        const listed = await introspector.listTables();
        const page = await introspector.readTablePage({ table: "audit_log" });

        expect(listed.filter((entry) => entry.name === "audit_log").map((entry) => entry.database)).toStrictEqual(["audit"]);
        expect(listed.filter((entry) => entry.name === "users").map((entry) => entry.database)).toStrictEqual(["default"]);
        expect(page.rows).toHaveLength(1);
    });

    it("refuses a replace whose tables span two databases, before it writes anything", async () => {
        expect.assertions(3);

        const staging = createRoutedGlobalImportStaging(schema, execs(), false);

        expect(() => {
            staging.assertScope(["users", "audit_log"]);
        }).toThrow(expect.objectContaining({ code: "GLOBAL_DATABASE_PLANE_UNSUPPORTED" }));
        expect(() => {
            staging.assertScope(["audit_log", "audit_note"]);
        }).not.toThrow();
        // A shard-local table in the same replace is not a second database.
        expect(() => {
            staging.assertScope(["users", "events"]);
        }).not.toThrow();
    });

    it("answers a plane with one changelog cursor with the coded refusal", () => {
        expect.assertions(1);

        expect(() => refuseGlobalPlane("changelog sync")()).toThrow(expect.objectContaining({ code: "GLOBAL_DATABASE_PLANE_UNSUPPORTED" }));
    });
});

describe("assertDistinctGlobalBindings", () => {
    it("accepts one binding per database", () => {
        expect.assertions(1);

        expect(() => {
            assertDistinctGlobalBindings({ audit: {}, billing: {}, default: {} });
        }).not.toThrow();
    });

    it("refuses two named databases on one binding, not only a named one on the default's", () => {
        expect.assertions(2);

        const shared = {};

        expect(() => {
            assertDistinctGlobalBindings({ audit: shared, billing: shared, default: {} });
        }).toThrow(/"audit" and "billing" resolve to the same D1 binding/u);
        expect(() => {
            assertDistinctGlobalBindings({ audit: shared, default: shared });
        }).toThrow(expect.objectContaining({ code: "MISCONFIGURED" }));
    });
});

describe("createCrossDatabaseReader", () => {
    beforeEach(() => {
        primary = createD1Exec();
        audit = createD1Exec();
    });

    afterEach(() => {
        primary.close();
        audit.close();
    });

    it("reads through the sibling database's writer and applies the policies of the tables a nested `with` reaches", async () => {
        expect.assertions(2);

        const writer = createD1CtxDb({ database: "audit", exec: audit.exec, schema });

        await writer.insert("audit_log", { _id: "l1", action: "login" }, { allowExplicitId: true });
        await writer.insert("audit_note", { _id: "n1", logId: "l1", visible: true }, { allowExplicitId: true });
        await writer.insert("audit_note", { _id: "n2", logId: "l1", visible: false }, { allowExplicitId: true });

        const read = createCrossDatabaseReader(schema, (database) => (database === "audit" ? writer : undefined));
        const page = await read("audit_log", { relationPolicies: { audit_note: { visible: true } }, with: { notes: true } });
        const notes = (page.page[0] as { notes: { _id: string }[] }).notes.map((note) => note._id);

        expect(page.page).toHaveLength(1);
        // The hidden note belongs to a row the caller's policy excludes; without the policy it would come back too.
        expect(notes).toStrictEqual(["n1"]);
    });

    it("refuses a table whose database has no writer", async () => {
        expect.assertions(1);

        const read = createCrossDatabaseReader(schema, () => undefined);

        await expect(read("audit_log", {})).rejects.toMatchObject({ code: "MISCONFIGURED" });
    });
});
