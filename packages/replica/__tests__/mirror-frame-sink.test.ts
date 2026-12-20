import { beforeAll, describe, expect, it, vi } from "vitest";

import { LocalMirror } from "../src/local-mirror";
import { createMirrorFrameSink, subscribeToMirror } from "../src/subscribe-mirror";
import { engines, loadEngines } from "./_helpers/storage-fixtures";

// eslint-disable-next-line vitest/require-top-level-describe -- the WASM engines are shared by every `describe.each` block of the file, so their init is file-scoped
beforeAll(loadEngines);

describe.each(engines)("mirror frame sink withdrawing a value (%s)", (_name, makeEngine) => {
    const reference = { __lunoraRef: "todos/list" };
    const withRow = async (): Promise<{ ids: () => string[]; mirror: LocalMirror; sink: ReturnType<typeof createMirrorFrameSink> }> => {
        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const sink = createMirrorFrameSink(mirror, reference);

        sink.apply([{ id: "x" }]);

        return { ids: () => mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => String(row.id)), mirror, sink };
    };

    it("keeps its memory of the rows when deleting them failed, so a later empty frame still removes them", async () => {
        expect.assertions(3);

        const { ids, mirror, sink } = await withRow();
        const applyDiff = vi.spyOn(mirror, "applyDiff").mockImplementationOnce(() => {
            throw new Error("storage unavailable");
        });

        expect(() => {
            sink.clear();
        }).toThrow("storage unavailable");
        expect(ids()).toStrictEqual(["x"]);

        applyDiff.mockRestore();
        // The recovery frame: the server's value is now empty, and the row the withdrawal could not delete goes.
        sink.apply([]);

        expect(ids()).toStrictEqual([]);
    });

    it("does not restore its memory over a clear that landed while the withdrawal was deleting", async () => {
        expect.assertions(2);

        const { ids, mirror, sink } = await withRow();

        vi.spyOn(mirror, "applyDiff").mockImplementationOnce(() => {
            // Another listener swept the table meanwhile, then the delete itself failed.
            mirror.clearData();

            throw new Error("storage unavailable");
        });

        expect(() => {
            sink.clear();
        }).toThrow("storage unavailable");

        // The sweep emptied the table: the next frame has to insert its rows again, which needs the memory to stay empty.
        sink.apply([{ id: "x" }]);

        expect(ids()).toStrictEqual(["x"]);
    });
});

describe.each(engines)("mirror frame sink after a reopen (%s)", (_name, makeEngine) => {
    // The first id decides the primary-key column's affinity, so SQLite may store the second one under another spelling
    // than the frame uses: the persisted key reads back as it was stored, while the frame still says what the server sent.
    it.each([
        ["an integer then a zero-padded string", [{ id: 2 }, { id: "01" }], [1, 2]],
        ["a bigint then a zero-padded string", [{ id: 2n }, { id: "01" }], [1, 2]],
        ["two strings", [{ id: "2" }, { id: "01" }], ["01", "2"]],
    ] as const)("keeps every row of a frame whose keys are %s", async (_label, frame, expected) => {
        expect.assertions(2);

        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const reference = { __lunoraRef: "todos/list" };
        const ids = (): unknown[] =>
            mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => (typeof row.id === "bigint" ? Number(row.id) : row.id));
        const first = createMirrorFrameSink(mirror, reference);

        first.apply([...frame]);
        first.dispose();

        // A reopened file: a new sink seeds its memory from the rows that are already there.
        const reopened = createMirrorFrameSink(mirror, reference);

        reopened.apply([...frame]);

        expect(ids()).toStrictEqual(expected);

        // Repeating the frame changes nothing: no row was lost to an alias.
        reopened.apply([...frame]);

        expect(ids()).toStrictEqual(expected);
    });

    // A build that renamed a table's primary key without bumping `version` leaves a file whose table has no such column.
    it("drops a persisted table that lacks the primary-key column instead of failing to build the sink", async () => {
        expect.assertions(4);

        const database = await makeEngine().open();
        const reference = { __lunoraRef: "todos/list" };
        const before = new LocalMirror({ db: database.adapter });
        const old = createMirrorFrameSink(before, reference);

        old.apply([{ id: "1", title: "old" }]);
        before.setOwner("fn_todos_list", "k");
        old.dispose();

        // The same file, reopened by a build whose primary key for the table is `uuid`.
        const mirror = new LocalMirror({ db: database.adapter, tables: { fn_todos_list: { primaryKey: "uuid" } } });
        const sink = createMirrorFrameSink(mirror, reference);

        // The rows of the old shape are gone with their claim, so nothing reads them as the new query's.
        expect(mirror.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);
        expect(mirror.ownerOf("fn_todos_list")).toBeUndefined();

        sink.apply([{ title: "new", uuid: "u1" }]);

        expect(mirror.query("SELECT uuid, title FROM fn_todos_list")).toStrictEqual([{ title: "new", uuid: "u1" }]);

        // The next frame is diffed against what was written, not against the old keys.
        sink.apply([{ title: "new", uuid: "u2" }]);

        expect(mirror.query("SELECT uuid FROM fn_todos_list")).toStrictEqual([{ uuid: "u2" }]);
    });

    it("drops a persisted table whose keys cannot be read instead of failing to build the sink", async () => {
        expect.assertions(2);

        const database = await makeEngine().open();
        const reference = { __lunoraRef: "todos/list" };
        const before = new LocalMirror({ db: database.adapter });
        const old = createMirrorFrameSink(before, reference);

        old.apply([{ id: "1" }]);
        old.dispose();

        const query = vi.spyOn(before, "query");

        query.mockImplementation((sql, params) => {
            if (sql.includes("AS pk")) {
                throw new Error("database disk image is malformed");
            }

            return Reflect.apply(Object.getPrototypeOf(before).query, before, [sql, params]);
        });

        const sink = createMirrorFrameSink(before, reference);

        query.mockRestore();
        sink.apply([{ id: "2" }]);

        expect(before.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "2" }]);
        expect(before.ownerOf("fn_todos_list")).toBeUndefined();
    });

    // The table is named from the function alone, so a second argument set shares it. Seeding the newcomer with every
    // key already in the table would delete the first set's rows on its first frame.
    it("does not seed a sink from rows a live sink of the same table wrote", async () => {
        expect.assertions(3);

        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const reference = { __lunoraRef: "todos/list" };
        const ids = (): unknown[] => mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => Number(row.id));
        const first = createMirrorFrameSink(mirror, reference);

        first.apply([{ id: 1 }, { id: 2 }]);

        const second = createMirrorFrameSink(mirror, reference);

        second.apply([{ id: 3 }]);
        first.apply([{ id: 1 }, { id: 2 }]);

        expect(ids()).toStrictEqual([1, 2, 3]);

        // Once every sink of the table is gone, a new one is a reopen again and seeds from the file.
        first.dispose();
        second.dispose();

        const reopened = createMirrorFrameSink(mirror, reference);

        reopened.apply([{ id: 3 }]);

        expect(ids()).toStrictEqual([3]);

        // A disposed sink is not counted twice.
        reopened.dispose();
        reopened.dispose();

        const again = createMirrorFrameSink(mirror, reference);

        again.apply([]);

        expect(ids()).toStrictEqual([]);
    });

    /** A mirror whose table holds rows `1` and `old` from an earlier session, with no sink live. */
    const reopenedMirror = async (): Promise<{ ids: () => string[]; mirror: LocalMirror }> => {
        const database = await makeEngine().open();
        const mirror = new LocalMirror({ db: database.adapter });
        const earlier = createMirrorFrameSink(mirror, { __lunoraRef: "todos/list" });

        earlier.apply([{ id: "1" }, { id: "old" }]);
        earlier.dispose();

        return { ids: () => mirror.query<{ id: unknown }>("SELECT id FROM fn_todos_list ORDER BY id").map((row) => String(row.id)), mirror };
    };

    it("lets the sink that is still live reconcile the persisted rows when the one that seeded stops before a frame", async () => {
        expect.assertions(1);

        const { ids, mirror } = await reopenedMirror();
        const reference = { __lunoraRef: "todos/list" };
        const stopped = createMirrorFrameSink(mirror, reference);
        const remaining = createMirrorFrameSink(mirror, reference);

        stopped.dispose();
        remaining.apply([{ id: "1" }]);

        // The server dropped `old` while the client was away: the first frame of the surviving sink removes it.
        expect(ids()).toStrictEqual(["1"]);
    });

    it("releases a sink whose subscription could not be created, so a retry still reconciles the persisted rows", async () => {
        expect.assertions(2);

        const { ids, mirror } = await reopenedMirror();
        const reference = { __lunoraRef: "todos/list" };
        const refusing = {
            subscribe: (): (() => void) => {
                throw new Error("unsupported argument");
            },
        };

        expect(() => subscribeToMirror(refusing, mirror, reference, {})).toThrow("unsupported argument");

        createMirrorFrameSink(mirror, reference).apply([{ id: "1" }]);

        expect(ids()).toStrictEqual(["1"]);
    });

    it("registers no sink when reading the persisted keys fails, so a retry still reconciles them", async () => {
        expect.assertions(2);

        const { ids, mirror } = await reopenedMirror();
        const reference = { __lunoraRef: "todos/list" };
        const persistedKeys = vi.spyOn(mirror, "persistedKeysOf").mockImplementationOnce(() => {
            throw new Error("storage unavailable");
        });

        expect(() => createMirrorFrameSink(mirror, reference)).toThrow("storage unavailable");

        persistedKeys.mockRestore();
        createMirrorFrameSink(mirror, reference).apply([{ id: "1" }]);

        expect(ids()).toStrictEqual(["1"]);
    });
});
