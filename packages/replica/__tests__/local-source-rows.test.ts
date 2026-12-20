import type { FunctionReference } from "@lunora/client";
import { LunoraClient } from "@lunora/client";
import { createLocalRows } from "@lunora/client/query";
import { encodeWire } from "@lunora/wire";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { memoryByteStore } from "../src/storage/byte-stores";
import type { ClientReplica } from "../src/storage/client-replica";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import { deriveTableName } from "../src/subscribe-mirror";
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

const connect = (store = memoryByteStore(), options: { keepWarmMs?: number } = {}) => {
    const { sockets, WebSocket } = createSocketHarness();
    const storage = createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store });
    const replicas: ClientReplica[] = [];
    const client = new LunoraClient({
        fetch: async () => jsonResponse({ result: null }),
        heartbeatIntervalMs: 0,
        keepWarmMs: options.keepWarmMs,
        localReplica: {
            storage: {
                connect: (host, connectOptions) => {
                    const replica = storage.connect(host, connectOptions);

                    replicas.push(replica);

                    return replica;
                },
            },
        },
        persistence: false,
        queryCache: false,
        url: "http://app.test",
        WebSocket,
    });

    closers.push(() => {
        client.close();
    });
    client.setAuthToken("tok", "user-a");

    return { client, replicas, socket: sockets[0], sockets, store };
};

describe("local source rows over the real replica", () => {
    afterEach(() => {
        for (const close of closers.splice(0)) {
            close();
        }
    });

    it("derives the table the replica writes", () => {
        expect.assertions(3);

        expect(deriveTableName("todos.list")).toBe("fn_todos_list");
        expect(deriveTableName("todos:list")).toBe("fn_todos_list");
        expect(deriveTableName("a/b:c.d")).toBe("fn_a_b_c_d");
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

    /** Open `socket` and answer its latest `subscribe` frame with `rows`. */
    const answer = (socket: HarnessSocket, rows: Record<string, unknown>[], cursor = 1): void => {
        socket.open();
        socket.receive({ cursor, data: rows, id: socket.frames().findLast((frame) => frame.type === "subscribe")?.id, type: "data" });
    };

    it("reads nothing for another argument set until its own first frame: the table holds one set's rows", async () => {
        expect.assertions(4);

        const { client, sockets } = connect();
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stopFirst = first.subscribe(() => undefined);
        const socket = sockets[0] as HarnessSocket;

        answer(socket, [{ id: "a", title: "list one" }]);
        await client.whenLocalReady();

        expect(first.getSnapshot()).toStrictEqual([{ id: "a", title: "list one" }]);

        // The args change: the first binding is released, a second one opts the same function in with other arguments.
        stopFirst();

        const second = createLocalRows(client, { args: { list: 2 }, fn: LIST });
        const stopSecond = second.subscribe(() => undefined);

        // The table still holds `{ list: 1 }`'s rows: none of them is an answer for `{ list: 2 }`.
        expect(second.getSnapshot()).toBeUndefined();

        answer(socket, [{ id: "b", title: "list two" }]);

        // Its first frame replaces the table.
        expect(second.getSnapshot()).toStrictEqual([{ id: "b", title: "list two" }]);
        expect(second.getSnapshot()).toBe(second.getSnapshot());

        stopSecond();
    });

    it("lets another argument set mirror when the hook left in React's order, with the query kept warm", async () => {
        expect.assertions(4);

        const { client, sockets } = connect(undefined, { keepWarmMs: 60_000 });
        const network = client.subscribe(LIST, { list: 1 }, () => undefined);
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stopFirst = first.subscribe(() => undefined);

        answer(sockets[0] as HarnessSocket, [{ id: "a", title: "list one" }]);
        await client.whenLocalReady();

        // The hook's args changed: its network subscription is cleaned up first and parks warm, then its local source.
        network();
        stopFirst();

        const onError = vi.fn<(error: { message: string }) => void>();
        const second = createLocalRows(client, { args: { list: 2 }, fn: LIST, onError });
        const stopSecond = second.subscribe(() => undefined);

        // Not refused for the first set's table, which nobody mirrors any more: the warm window only keeps its network value.
        expect(onError).not.toHaveBeenCalled();

        answer(sockets[0] as HarnessSocket, [{ id: "b", title: "list two" }], 2);

        expect(second.getSnapshot()).toStrictEqual([{ id: "b", title: "list two" }]);
        // The first set keeps its rows for a later remount, but they are no longer the open table's owner.
        expect(first.getSnapshot()).toBeUndefined();
        expect(onError).not.toHaveBeenCalled();

        stopSecond();
    });

    it("lets another argument set mirror after a plain consumer re-attached to the warm query the last mirror left", async () => {
        expect.assertions(2);

        const { client, sockets } = connect(undefined, { keepWarmMs: 60_000 });
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stopFirst = first.subscribe(() => undefined);

        answer(sockets[0] as HarnessSocket, [{ id: "a", title: "list one" }]);
        await client.whenLocalReady();
        stopFirst();

        // A consumer that does not mirror takes the warm query back and stays.
        const plain = client.subscribe(LIST, { list: 1 }, () => undefined);
        const onError = vi.fn<(error: { message: string }) => void>();
        const second = createLocalRows(client, { args: { list: 2 }, fn: LIST, onError });
        const stopSecond = second.subscribe(() => undefined);

        expect(onError).not.toHaveBeenCalled();

        answer(sockets[0] as HarnessSocket, [{ id: "b", title: "list two" }], 2);

        expect(second.getSnapshot()).toStrictEqual([{ id: "b", title: "list two" }]);

        stopSecond();
        plain();
    });

    it("reads the rows a query confirmed again after it was released, with the network down", async () => {
        expect.assertions(2);

        const { client, sockets } = connect();
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stop = first.subscribe(() => undefined);

        answer(sockets[0] as HarnessSocket, [{ id: "a", title: "list one" }]);
        await client.whenLocalReady();
        stop();

        // A remount of the same query: no frame is needed, the retained rows are its own.
        const again = createLocalRows(client, { args: { list: 1 }, fn: LIST });

        expect(again.getSnapshot()).toStrictEqual([{ id: "a", title: "list one" }]);

        // Another set reads nothing from them, before it subscribes or after.
        const other = createLocalRows(client, { args: { list: 2 }, fn: LIST });

        expect(other.getSnapshot()).toBeUndefined();
    });

    it("keeps each query's retained rows apart across a reload", async () => {
        expect.assertions(3);

        const store = memoryByteStore();
        const { client, replicas, sockets } = connect(store);
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stop = first.subscribe(() => undefined);

        answer(sockets[0] as HarnessSocket, [{ id: "a", title: "list one" }]);
        await client.whenLocalReady();
        stop();
        // Closing starts a flush it does not await: wait until the rows are on disk, as a reload finds them.
        await replicas.at(-1)?.flush();
        client.close();

        // The page was reloaded with no network: the file is all there is.
        const { client: reloaded } = connect(store);

        await reloaded.whenLocalReady();

        expect(createLocalRows(reloaded, { args: { list: 1 }, fn: LIST }).getSnapshot()).toStrictEqual([{ id: "a", title: "list one" }]);
        expect(createLocalRows(reloaded, { args: { list: 2 }, fn: LIST }).getSnapshot()).toBeUndefined();
        expect(createLocalRows(reloaded, { args: { list: 1 }, fn: LIST, shardKey: "other" }).getSnapshot()).toBeUndefined();
    });

    it("gives a binding the replica will refuse nothing to read before it subscribes", async () => {
        expect.assertions(3);

        const { client, sockets } = connect();
        const first = createLocalRows(client, { args: { list: 1 }, fn: LIST });
        const stop = first.subscribe(() => undefined);

        answer(sockets[0] as HarnessSocket, [{ id: "a", title: "list one" }]);
        await client.whenLocalReady();

        const refused = createLocalRows(client, { args: { list: 2 }, fn: LIST });

        // The first render of a second binding reads before its `subscribe` is refused: the live owner's rows are not its own.
        expect(refused.getSnapshot()).toBeUndefined();
        expect(first.getSnapshot()).toStrictEqual([{ id: "a", title: "list one" }]);

        // A different function whose name derives the same table is no owner either.
        expect(createLocalRows(client, { args: { list: 1 }, fn: fnRef("todos:list") }).getSnapshot()).toBeUndefined();

        stop();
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
