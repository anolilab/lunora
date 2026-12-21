import { beforeAll, describe, expect, it } from "vitest";

import { LocalMirror } from "../src/local-mirror";
import { createMirrorFrameSink } from "../src/subscribe-mirror";
import { engines, loadEngines } from "./_helpers/storage-fixtures";

// eslint-disable-next-line vitest/require-top-level-describe -- the WASM engines are shared by every `describe.each` block of the file, so their init is file-scoped
beforeAll(loadEngines);

describe.each(engines)("local mirror table ownership (%s)", (_name, makeEngine) => {
    const open = async (): Promise<LocalMirror> => {
        const database = await makeEngine().open();

        return new LocalMirror({ db: database.adapter });
    };

    it("keeps one owner per table whatever the letter case of the name, as SQLite does", async () => {
        expect.assertions(3);

        const mirror = await open();

        mirror.setOwner("fn_Todos", "first");

        // `fn_todos` is the same table to SQLite: one claim, not two that disagree about whose rows they are.
        expect(mirror.ownerOf("fn_todos")).toBe("first");

        mirror.setOwner("fn_todos", "second");

        expect(mirror.ownerOf("fn_Todos")).toBe("second");
        expect(mirror.query("SELECT key FROM __lunora_mirror_meta WHERE key LIKE 'owner:%'")).toHaveLength(1);
    });

    it("finds a table that exists under another letter case", async () => {
        expect.assertions(2);

        const mirror = await open();
        const sink = createMirrorFrameSink(mirror, { __lunoraRef: "todos:List" });

        sink.apply([{ id: "1" }]);
        sink.dispose();

        // A build that derives the lower-case name reads the table the earlier one wrote.
        expect(mirror.persistedKeysOf("fn_todos_list")).toStrictEqual(["1"]);
        expect(mirror.persistedKeysOf("fn_todos_List")).toStrictEqual(["1"]);
    });

    it("forgets who owned a table when the data is cleared", async () => {
        expect.assertions(3);

        const mirror = await open();
        const sink = createMirrorFrameSink(mirror, { __lunoraRef: "todos:list" });

        sink.apply([{ id: "1" }]);
        mirror.setOwner("fn_todos_list", "key");
        mirror.clearData();

        // The rows are gone: a record still naming the table would read as "this query's, and it has no rows".
        expect(mirror.ownerOf("fn_todos_list")).toBeUndefined();
        expect(mirror.query("SELECT key FROM __lunora_mirror_meta WHERE key LIKE 'owner:%'")).toStrictEqual([]);
        expect(mirror.query("SELECT key FROM __lunora_mirror_meta WHERE key = 'schema_version'")).toHaveLength(1);
    });

    it("reads a table's configured primary key under any spelling of its name", async () => {
        expect.assertions(3);

        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter, tables: { fn_Todos: { primaryKey: "key" } } });

        mirror.applyDiff({ changes: [{ data: { key: "a", title: "one" }, type: "insert" }], table: "fn_Todos", timestamp: 0 });

        expect(mirror.primaryKeyOf("fn_todos")).toBe("key");

        // A sink for the other spelling registers `fn_todos`: it must find the key, and must not take the populated table for a misfit.
        const sink = createMirrorFrameSink(mirror, { __lunoraRef: "todos" });

        expect(mirror.persistedKeysOf("fn_todos")).toStrictEqual(["a"]);

        sink.apply([{ key: "a", title: "one" }]);

        expect(mirror.query("SELECT key FROM fn_Todos")).toStrictEqual([{ key: "a" }]);
    });

    it("keeps tables named like members of an object, as any other name", async () => {
        expect.assertions(2);

        const database = await makeEngine().open();
        // A JSON-shaped configuration can carry an own `__proto__`, which an object literal would treat as the prototype.
        const tables = JSON.parse('{"constructor":{"primaryKey":"key"},"__proto__":{"primaryKey":"other"}}') as Record<string, { primaryKey: string }>;
        const mirror = new LocalMirror({ db: database.adapter, tables });

        expect([...mirror.mirroredTables].toSorted()).toStrictEqual(["__proto__", "constructor"]);
        // A table that was never configured has the default key, not what the object's own members make of its name.
        expect(mirror.primaryKeyOf("toString")).toBe("id");
    });

    it("lists a configured table under the spelling it was given", async () => {
        expect.assertions(1);

        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter, tables: { fn_Todos: { primaryKey: "key" } } });

        mirror.registerTable("fn_todos", {});

        expect(mirror.mirroredTables).toStrictEqual(["fn_Todos"]);
    });

    it("does not add a column that exists under another spelling", async () => {
        expect.assertions(2);

        const mirror = await open();

        mirror.applyDiff({ changes: [{ data: { id: "1", Title: "old" }, type: "insert" }], table: "fn_Todos", timestamp: 0 });

        // SQLite takes `title` for `Title`: adding it would be refused as a duplicate column, and the row written.
        expect(() => {
            mirror.applyDiff({ changes: [{ data: { id: "1", title: "new" }, type: "insert" }], table: "fn_todos", timestamp: 1 });
        }).not.toThrow();
        expect(mirror.query("SELECT Title FROM fn_Todos")).toStrictEqual([{ Title: "new" }]);
    });

    it("starts a file written under the previous owner-record format cold", async () => {
        expect.assertions(4);

        const database = await makeEngine().open();
        const earlier = new LocalMirror({ db: database.adapter });

        earlier.applyDiff({ changes: [{ data: { id: "1" }, type: "insert" }], table: "fn_Todos", timestamp: 0 });

        // The previous format kept a record under the table's spelling as written, and the version before this one.
        database.adapter.exec("DELETE FROM __lunora_mirror_meta WHERE key LIKE 'owner:%'");
        database.adapter.exec("INSERT INTO __lunora_mirror_meta (key, value) VALUES ('owner:fn_Todos', 'a')");
        database.adapter.exec("UPDATE __lunora_mirror_meta SET value = '4' WHERE key = 'schema_version'");

        const reopened = new LocalMirror({ db: database.adapter });

        // A literal record beside a folded one could name another query's rows as this one's: nothing of it is trusted.
        expect(reopened.resetOnOpen).toBe(true);
        expect(reopened.ownerOf("fn_todos")).toBeUndefined();
        expect(reopened.query("SELECT name FROM sqlite_master WHERE name = 'fn_Todos'")).toStrictEqual([]);
        expect(reopened.query("SELECT value FROM __lunora_mirror_meta WHERE key = 'schema_version'")).toStrictEqual([{ value: "5" }]);
    });

    it("shares one registry between sinks whose tables differ only in case, so neither deletes the other's rows", async () => {
        expect.assertions(3);

        const mirror = await open();
        const upper = createMirrorFrameSink(mirror, { __lunoraRef: "Todos" });

        upper.apply([{ id: "1" }, { id: "2" }]);

        // SQLite takes `fn_todos` for `fn_Todos`: a second sink for it joins the first's table, it does not reconcile it away.
        const lower = createMirrorFrameSink(mirror, { __lunoraRef: "todos" });

        lower.apply([{ id: "3" }, { id: "4" }]);

        expect(mirror.query<{ id: string }>("SELECT id FROM fn_Todos ORDER BY id").map((row) => row.id)).toStrictEqual(["1", "2", "3", "4"]);

        // The first sink's own frame is unchanged, so it applies nothing: the rows it holds must still be there.
        upper.apply([{ id: "1" }, { id: "2" }]);

        expect(mirror.query<{ id: string }>("SELECT id FROM fn_Todos ORDER BY id").map((row) => row.id)).toStrictEqual(["1", "2", "3", "4"]);

        // Once both are gone, a reopened sink starts from what the file holds, as for any table nobody writes.
        upper.dispose();
        lower.dispose();

        const reopened = createMirrorFrameSink(mirror, { __lunoraRef: "TODOS" });

        reopened.apply([{ id: "1" }]);

        expect(mirror.query<{ id: string }>("SELECT id FROM fn_Todos ORDER BY id").map((row) => row.id)).toStrictEqual(["1"]);
    });

    it("tells the sinks of a table that was dropped under another spelling of its name", async () => {
        expect.assertions(2);

        const mirror = await open();
        const sink = createMirrorFrameSink(mirror, { __lunoraRef: "todos:list" });

        sink.apply([{ id: "1", title: "a" }]);

        // A direct caller names the table in capitals: SQLite drops the one table, and its sink must hear of it.
        mirror.dropTable("FN_TODOS_LIST");

        expect(mirror.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        sink.apply([{ id: "1", title: "a" }]);

        expect(mirror.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);
    });

    it("tells the sinks of a table it dropped, so the next frame builds the table again", async () => {
        expect.assertions(3);

        const mirror = await open();
        const reference = { __lunoraRef: "todos:list" };
        const sink = createMirrorFrameSink(mirror, reference);
        const other = createMirrorFrameSink(mirror, { __lunoraRef: "notes:list" });

        sink.apply([{ id: "1", title: "a" }]);
        other.apply([{ id: "n", title: "keep" }]);

        // A table a build declares with another primary key: the lookup drops it, and says nothing to the sink.
        mirror.registerTable("fn_todos_list", { primaryKey: "uuid" });

        expect(mirror.persistedKeysOf("fn_todos_list")).toStrictEqual([]);

        // The same frame again: the sink must not take it for "unchanged" over a table that is gone.
        mirror.registerTable("fn_todos_list", { primaryKey: "id" });
        sink.apply([{ id: "1", title: "a" }]);

        expect(mirror.query("SELECT id, title FROM fn_todos_list")).toStrictEqual([{ id: "1", title: "a" }]);
        // The other table's memory is untouched by the drop of this one.
        expect(mirror.query("SELECT id FROM fn_notes_list")).toStrictEqual([{ id: "n" }]);
    });
});
