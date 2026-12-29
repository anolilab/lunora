import { afterEach, describe, expect, it } from "vitest";

import Database from "#sqlite";

import type { SqliteDatabase } from "../src/drivers/sqlite-types";
import { createNodeSocketHost } from "../src/node-socket-host";

const open: SqliteDatabase[] = [];

const makeHost = () => {
    const database = new Database(":memory:");

    open.push(database);

    return createNodeSocketHost(database);
};

describe("getSockets(tag) tag index", () => {
    afterEach(() => {
        for (const database of open.splice(0)) {
            database.close();
        }
    });

    it("returns exactly the sockets carrying the tag through accept, setTag, removeTag and close", () => {
        expect.assertions(10);

        const host = makeHost();
        const a = host.socket.accept({}, undefined, ["room:1", "user:a"]);
        const b = host.socket.accept({}, undefined, ["room:1"]);
        const c = host.socket.accept({}, undefined, ["room:2"]);

        expect(host.socket.getSockets("room:1")).toEqual([a, b]);
        expect(host.socket.getSockets("room:2")).toEqual([c]);
        expect(host.socket.getSockets("missing")).toEqual([]);

        host.socket.setTag?.(c, "room:1");

        expect(new Set(host.socket.getSockets("room:1"))).toEqual(new Set([a, b, c]));

        host.socket.removeTag?.(b, "room:1");

        expect(new Set(host.socket.getSockets("room:1"))).toEqual(new Set([a, c]));

        host.socket.removeTag?.(a);

        expect(host.socket.getSockets("user:a")).toEqual([]);
        expect(host.socket.getSockets("room:1")).toEqual([c]);

        c.close();

        expect(host.socket.getSockets("room:1")).toEqual([]);
        expect(host.socket.getSockets("room:2")).toEqual([]);
        expect(host.socket.getSockets()).toEqual([a, b]);
    });

    it("rebuilds the index for restored sockets and drops it on a recycle", () => {
        expect.assertions(3);

        const host = makeHost();
        const a = host.socket.accept({}, undefined, ["room:1"]);
        const id = host.socket.idFor(a);

        host.simulateRecycle();

        expect(host.socket.getSockets("room:1")).toEqual([]);

        const restored = host.restoreSocket(id, undefined);

        expect(host.socket.getSockets("room:1")).toEqual([restored]);

        restored.close();

        expect(host.socket.getSockets("room:1")).toEqual([]);
    });

    it("answers one handle for an id restored while it is still live", () => {
        expect.assertions(2);

        const host = makeHost();
        const a = host.socket.accept({}, undefined, ["room:1"]);
        const restored = host.restoreSocket(host.socket.idFor(a), undefined);

        expect(host.socket.getSockets("room:1")).toEqual([restored]);
        expect(host.socket.getSockets()).toEqual([restored]);
    });

    it("drops the live entry from the tag index when the handle it replaced is closed", () => {
        expect.assertions(2);

        const host = makeHost();
        const a = host.socket.accept({}, undefined, ["room:1"]);

        host.restoreSocket(host.socket.idFor(a), undefined);
        a.close();

        expect(host.socket.getSockets()).toEqual([]);
        expect(host.socket.getSockets("room:1")).toEqual([]);
    });
});
