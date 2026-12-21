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
