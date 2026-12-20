import type { FunctionReference } from "@lunora/client";
import { LunoraClient } from "@lunora/client";
import { encodeWire } from "@lunora/wire";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

import { createLocalRows, localTableName } from "../../../shared/local-source";
import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { memoryByteStore } from "../src/storage/byte-stores";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { HarnessSocket } from "./_helpers/socket-harness";
import { createSocketHarness, fnRef, jsonResponse } from "./_helpers/socket-harness";

/**
 * What a query hook's `"local"` source reads is `SELECT * FROM <table>` over the rows the real replica stored, so its
 * type (`LocalRowsOf`) is only honest if this is what comes back. A fake port cannot say.
 */

const LIST: FunctionReference = fnRef("todos.list");

// The row as the server sends it: a boolean, a nested object, an array, a null, bytes and a bigint.
const SERVER_ROW = { bytes: new Uint8Array([1, 2]), count: 7n, done: true, id: "a", meta: { tag: "x" }, missing: null, tags: ["p", "q"], title: "one" };

const closers: (() => void)[] = [];

const connect = (store = memoryByteStore()) => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        fetch: async () => jsonResponse({ result: null }),
        heartbeatIntervalMs: 0,
        localReplica: { storage: createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store }) },
        persistence: false,
        queryCache: false,
        url: "http://app.test",
        WebSocket,
    });

    closers.push(() => {
        client.close();
    });
    client.setAuthToken("tok", "user-a");

    return { client, socket: sockets[0], sockets, store };
};

describe("local source rows over the real replica", () => {
    afterEach(() => {
        for (const close of closers.splice(0)) {
            close();
        }
    });

    it("derives the table the replica writes", () => {
        expect.assertions(3);

        expect(localTableName("todos.list")).toBe("fn_todos_list");
        expect(localTableName("todos:list")).toBe("fn_todos_list");
        expect(localTableName("a/b:c.d")).toBe("fn_a_b_c_d");
    });

    it("hands back each cell as SQLite stores it, which is what LocalRowsOf says", async () => {
        expect.assertions(3);

        const { client, sockets } = connect();
        const rows = createLocalRows(client, { args: {}, fn: LIST });
        const seen: unknown[] = [];
        const stop = rows.subscribe(() => {
            seen.push(rows.getSnapshot());
        });

        const socket = sockets[0] as HarnessSocket;

        socket.open();

        const subscribe = socket.frames().find((frame) => frame.type === "subscribe");

        socket.receive({ cursor: 1, data: encodeWire([SERVER_ROW]), id: subscribe?.id, type: "data" });
        await client.whenLocalReady();

        const row = ((rows.getSnapshot() ?? [])[0] ?? {}) as Record<string, unknown>;

        // `done: true` is `1`, nested values are JSON text, `null` stays `NULL`; strings are kept, bytes are bytes, and an
        // integer is a number or a bigint depending on the driver (this one reads it as a number).
        expect({ ...row, bytes: [...(row.bytes as Uint8Array)] }).toStrictEqual({
            bytes: [1, 2],
            count: 7,
            done: 1,
            id: "a",
            meta: '{"tag":"x"}',
            missing: null,
            tags: '["p","q"]',
            title: "one",
        });
        // A listener that was told about the change saw rows, not the cold "cannot know".
        expect(seen.some((snapshot) => Array.isArray(snapshot) && snapshot.length === 1)).toBe(true);
        // The same array until something changes: what `useSyncExternalStore` needs to not loop.
        expect(rows.getSnapshot()).toBe(rows.getSnapshot());

        stop();
    });

    it("answers undefined until a row has been mirrored, and an empty list once the table exists", async () => {
        expect.assertions(4);

        const { client, sockets } = connect();
        const rows = createLocalRows(client, { args: {}, fn: LIST });
        const stop = rows.subscribe(() => undefined);

        expect(rows.getSnapshot()).toBeUndefined();

        const socket = sockets[0] as HarnessSocket;

        socket.open();

        const subscribe = socket.frames().find((frame) => frame.type === "subscribe");

        // A result that has only ever been empty creates no table (there is no row to take its columns from): that reads as
        // "cannot know", the same as before any frame. This is the limit of a `"local"` read, which `"local-then-network"` does not share.
        socket.receive({ cursor: 1, data: [], id: subscribe?.id, type: "data" });
        await client.whenLocalReady();

        expect(rows.getSnapshot()).toBeUndefined();

        socket.receive({ cursor: 2, data: [{ id: "a", title: "one" }], id: subscribe?.id, type: "data" });

        expect(rows.getSnapshot()).toHaveLength(1);

        // Once the table exists, a result that empties it is a real, empty answer.
        socket.receive({ cursor: 3, data: [], id: subscribe?.id, type: "data" });

        expect(rows.getSnapshot()).toStrictEqual([]);

        stop();
    });

    it("stores a single-object result as one row and a scalar result as none", async () => {
        expect.assertions(2);

        const { client, sockets } = connect();
        const single = createLocalRows(client, { args: {}, fn: LIST });
        const stop = single.subscribe(() => undefined);

        const socket = sockets[0] as HarnessSocket;

        socket.open();

        const subscribe = socket.frames().find((frame) => frame.type === "subscribe");

        socket.receive({ cursor: 1, data: { id: "only", title: "one" }, id: subscribe?.id, type: "data" });
        await client.whenLocalReady();

        expect(single.getSnapshot()).toStrictEqual([{ id: "only", title: "one" }]);

        socket.receive({ cursor: 2, data: 42, id: subscribe?.id, type: "data" });

        expect(single.getSnapshot()).toStrictEqual([]);

        stop();
    });

    it("keeps serving the previous argument set's rows until the new set's first frame: the replica holds one table per function", async () => {
        expect.assertions(4);

        const { client, sockets } = connect();
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stopFirst = first.subscribe(() => undefined);
        const socket = sockets[0] as HarnessSocket;

        socket.open();

        const subscribe = socket.frames().find((frame) => frame.type === "subscribe");

        socket.receive({ cursor: 1, data: [{ id: "a", title: "list one" }], id: subscribe?.id, type: "data" });
        await client.whenLocalReady();

        expect(first.getSnapshot()).toStrictEqual([{ id: "a", title: "list one" }]);

        // The args change: the first binding is released, a second one opts the same function in with other arguments.
        stopFirst();

        const second = createLocalRows(client, { args: { list: 2 }, fn: LIST });
        const stopSecond = second.subscribe(() => undefined);

        // Nothing has arrived for `{ list: 2 }` yet, and the table is still the first set's: the rows read are not this query's.
        expect(second.getSnapshot()).toStrictEqual([{ id: "a", title: "list one" }]);

        const resubscribe = socket.frames().findLast((frame) => frame.type === "subscribe");

        socket.receive({ cursor: 1, data: [{ id: "b", title: "list two" }], id: resubscribe?.id, type: "data" });

        // Its first frame replaces the table.
        expect(second.getSnapshot()).toStrictEqual([{ id: "b", title: "list two" }]);
        expect(second.getSnapshot()).toBe(second.getSnapshot());

        stopSecond();
    });

    it("reads no rows from a client built without a replica instead of throwing", () => {
        expect.assertions(2);

        const { WebSocket } = createSocketHarness();
        const client = new LunoraClient({
            fetch: async () => jsonResponse({ result: null }),
            heartbeatIntervalMs: 0,
            persistence: false,
            queryCache: false,
            url: "http://app.test",
            WebSocket,
        });
        const errors: string[] = [];
        const rows = createLocalRows(client, {
            args: {},
            fn: LIST,
            onError: (error) => {
                errors.push(error.message);
            },
        });

        closers.push(() => {
            client.close();
        });

        const stop = rows.subscribe(() => undefined);

        expect(rows.getSnapshot()).toBeUndefined();
        expect(errors).toStrictEqual(["no `localReplica` option"]);

        stop();
    });
});
