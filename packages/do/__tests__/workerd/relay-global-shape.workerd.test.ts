import { env, evictDurableObject, runDurableObjectAlarm } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import openSocket from "./open-socket";
import type { TestSyncDO } from "./test-worker";

/**
 * A `.global()` shape held by a socket on a RELAY, against real Durable Objects and a real D1. The relay reads D1
 * itself and polls it from its own alarm, so what matters here is that the alarm, the durable baseline and the socket's
 * attachment carry the shape across an eviction.
 */

interface Frame {
    reset?: boolean;
    rowsPatch?: { key: string; op: string }[];
    type: string;
}

interface ShapeSocket {
    /** Resolves with every poke, as `op:key` entries, once `count` of them have arrived. */
    pokes: (count: number) => Promise<string[][]>;
    ws: WebSocket;
}

const stub = (name: string): DurableObjectStub<TestSyncDO> => env.SYNC.get(env.SYNC.idFromName(name));

const open = async (target: DurableObjectStub<TestSyncDO>, userId: string): Promise<ShapeSocket> => {
    const { until, ws } = await openSocket<Frame>(target, userId);

    return {
        pokes: async (count) => {
            const parts = await until((frame) => frame.type === "pokePart", count);

            return parts.map((frame) => [...(frame.reset === true ? ["reset"] : []), ...(frame.rowsPatch ?? []).map(({ key, op }) => `${op}:${key}`)]);
        },
        ws,
    };
};

const subscribe = (socket: ShapeSocket): void => {
    socket.ws.send(JSON.stringify({ id: "g1", shape: { args: {}, name: "myProfiles" }, type: "shape_subscribe" }));
};

const insert = async (id: string, userId: string): Promise<void> => {
    await env.GLOBAL_DB.prepare("INSERT INTO profiles (id, user_id) VALUES (?, ?)").bind(id, userId).run();
};

const remove = async (id: string): Promise<void> => {
    await env.GLOBAL_DB.prepare("DELETE FROM profiles WHERE id = ?").bind(id).run();
};

describe("relay global shapes (workerd e2e)", () => {
    beforeEach(async () => {
        await env.GLOBAL_DB.exec("DROP TABLE IF EXISTS profiles");
        await env.GLOBAL_DB.exec("CREATE TABLE profiles (id TEXT PRIMARY KEY, user_id TEXT NOT NULL)");
        await insert("a1", "user-a");
        await insert("b1", "user-b");
    });

    it("seeds each socket with its own user's rows and follows the store from the relay's alarm", async () => {
        expect.assertions(3);

        const relay = stub("global-shape-room::relay::0");
        const ada = await open(relay, "user-a");
        const bob = await open(relay, "user-b");

        subscribe(ada);
        subscribe(bob);
        await Promise.all([ada.pokes(1), bob.pokes(1)]);
        await insert("a2", "user-a");
        await remove("b1");

        // `true`: an alarm was armed on the relay itself.
        await expect(runDurableObjectAlarm(relay)).resolves.toBe(true);
        await expect(ada.pokes(2)).resolves.toStrictEqual([["reset", "insert:a1"], ["insert:a2"]]);
        await expect(bob.pokes(2)).resolves.toStrictEqual([["reset", "insert:b1"], ["delete:b1"]]);

        ada.ws.close(1000, "done");
        bob.ws.close(1000, "done");
    });

    it("reports a row deleted while the relay was evicted", async () => {
        expect.assertions(2);

        const relay = stub("global-shape-evict-room::relay::0");
        const socket = await open(relay, "user-a");

        subscribe(socket);
        await socket.pokes(1);
        await evictDurableObject(relay);
        await remove("a1");

        await expect(runDurableObjectAlarm(relay)).resolves.toBe(true);
        await expect(socket.pokes(2)).resolves.toStrictEqual([["reset", "insert:a1"], ["delete:a1"]]);

        socket.ws.close(1000, "done");
    });

    it("serves a subscribe that wakes the relay", async () => {
        expect.assertions(1);

        const relay = stub("global-shape-cold-room::relay::0");
        const socket = await open(relay, "user-a");

        await evictDurableObject(relay);
        subscribe(socket);

        await expect(socket.pokes(1)).resolves.toStrictEqual([["reset", "insert:a1"]]);

        socket.ws.close(1000, "done");
    });

    it("keeps an owner-held subscriber live beside a relay-held one", async () => {
        expect.assertions(2);

        const owner = stub("global-shape-promoted-room");
        const relay = stub("global-shape-promoted-room::relay::0");
        const held = await open(owner, "user-a");

        subscribe(held);
        await held.pokes(1);

        const relayed = await open(relay, "user-a");

        subscribe(relayed);
        await relayed.pokes(1);
        await remove("a1");
        await runDurableObjectAlarm(owner);
        await runDurableObjectAlarm(relay);

        await expect(held.pokes(2)).resolves.toStrictEqual([["reset", "insert:a1"], ["delete:a1"]]);
        await expect(relayed.pokes(2)).resolves.toStrictEqual([["reset", "insert:a1"], ["delete:a1"]]);

        held.ws.close(1000, "done");
        relayed.ws.close(1000, "done");
    });
});
