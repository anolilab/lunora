import { beforeAll, describe, expect, it } from "vitest";

import { memoryByteStore } from "../src/storage/byte-stores";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import { engines, loadEngines } from "./_helpers/storage-fixtures";

// eslint-disable-next-line vitest/require-top-level-describe -- the WASM engines are shared by every `describe.each` block of the file, so their init is file-scoped
beforeAll(loadEngines);

describe.each(engines)("a local read cannot change the replica (%s)", (_name, makeEngine) => {
    const open = async () => {
        const replica = createSnapshotStorage({ engine: makeEngine(), store: memoryByteStore() }).connect({
            fingerprint: () => "subj:a",
            isWriter: () => true,
            unresolved: () => false,
        });

        replica.register("k", { __lunoraRef: "todos:list" });
        await replica.whenReady();
        replica.confirmed("k", [{ id: "1" }, { id: "2" }]);

        return replica;
    };

    type Replica = Awaited<ReturnType<typeof open>>;

    const ids = (replica: Replica): string[] => replica.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => String(row.id));

    it.each([
        ["a second statement", "SELECT 1; DELETE FROM fn_todos_list", /more than one/],
        ["a statement behind a comment that hides a semicolon", "SELECT 1 -- ;\n; DELETE FROM fn_todos_list", /more than one/],
        ["a delete", "DELETE FROM fn_todos_list", /SELECT, WITH or VALUES/],
        ["a delete behind a common table expression", "WITH gone AS (SELECT 1) DELETE FROM fn_todos_list", /readonly|does not return data/],
        ["an insert that returns rows", "INSERT INTO fn_todos_list (id) VALUES ('9') RETURNING id", /SELECT, WITH or VALUES/],
        ["an update", "UPDATE fn_todos_list SET id = id || 'x' WHERE id = '1'", /SELECT, WITH or VALUES/],
        ["a write behind a leading comment", "/* read */ DELETE FROM fn_todos_list", /SELECT, WITH or VALUES/],
        ["a drop", "DROP TABLE fn_todos_list", /SELECT, WITH or VALUES/],
        ["a pragma", "PRAGMA writable_schema = 1", /SELECT, WITH or VALUES/],
        ["an attach", "ATTACH DATABASE ':memory:' AS other", /SELECT, WITH or VALUES/],
        ["an empty statement", "  -- nothing\n ", /needs a statement/],
        ["a string that never closes", "SELECT id FROM fn_todos_list WHERE id = 'x", /unterminated/],
        ["a quoted name that never closes", "SELECT id AS [x FROM fn_todos_list", /unterminated/],
        ["a statement after a trailing semicolon and an open comment", "SELECT 1; /* ok */ DELETE FROM fn_todos_list /* open", /more than one/],
    ])("refuses %s and leaves the rows alone", async (_label, sql, message) => {
        expect.assertions(2);

        const replica = await open();

        expect(() => replica.query(sql)).toThrow(message);
        expect(ids(replica)).toStrictEqual(["1", "2"]);

        await replica.close();
    });

    it.each([
        ["a select", "SELECT id FROM fn_todos_list ORDER BY id"],
        ["a trailing semicolon", "SELECT id FROM fn_todos_list ORDER BY id;"],
        ["a common table expression", "WITH t AS (SELECT id FROM fn_todos_list) SELECT id FROM t ORDER BY id"],
        ["a semicolon inside a string", "SELECT id FROM fn_todos_list WHERE ';' = ';' ORDER BY id"],
        ["a write keyword inside a quoted name", `SELECT id AS "delete; drop" FROM fn_todos_list ORDER BY id`],
        ["a leading comment", "-- all\nSELECT id FROM fn_todos_list ORDER BY id"],
        ["a values list", "VALUES (1), (2)"],
        ["a quoted name right after the keyword", `SELECT"id"FROM fn_todos_list ORDER BY id`],
        ["a backtick name right after WITH", "WITH`t`AS (SELECT id FROM fn_todos_list) SELECT id FROM t ORDER BY id"],
        ["a block comment that never closes", "SELECT id FROM fn_todos_list ORDER BY id /* note"],
        ["a block comment that never closes after the semicolon", "SELECT id FROM fn_todos_list ORDER BY id; /* note"],
    ])("still answers %s", async (_label, sql) => {
        expect.assertions(1);

        const replica = await open();

        expect(replica.query(sql)).toHaveLength(2);

        await replica.close();
    });

    it("keeps mirroring after a refused read, a failed read and a successful one", async () => {
        expect.assertions(3);

        const replica = await open();

        expect(() => replica.query("WITH gone AS (SELECT 1) DELETE FROM fn_todos_list")).toThrow(/readonly|does not return data/);
        expect(() => replica.query("SELECT * FROM no_such_table")).toThrow(/no_such_table/);

        replica.query("SELECT 1");
        // A read that left the database read-only would make this frame fail silently, as a frame the mirror cannot take is dropped.
        replica.confirmed("k", [{ id: "1" }, { id: "2" }, { id: "3" }]);

        expect(ids(replica)).toStrictEqual(["1", "2", "3"]);

        await replica.close();
    });
});
