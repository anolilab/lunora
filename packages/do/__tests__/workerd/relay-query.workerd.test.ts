import { env, evictDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { TestSyncDO } from "./test-worker";

/**
 * A live query held by a socket on a RELAY, against real Durable Objects: the owner runs it, the relay keeps the
 * subscription. The evictions are the part an in-process rig cannot show, since both DOs then rebuild from storage and
 * the socket's hibernation attachment alone.
 */

interface Frame {
    cursor?: number;
    data?: unknown;
    id?: string;
    type: string;
}

interface OpenSocket {
    frames: Frame[];
    /** Resolves once `count` frames for `id` match, with the last of them. */
    until: (id: string, match: (frame: Frame) => boolean, count: number) => Promise<Frame | undefined>;
    /** Resolves once `count` values have arrived for `id`, with the last one's snapshot. */
    values: (id: string, count: number) => Promise<unknown>;
    ws: WebSocket;
}

const stub = (name: string): DurableObjectStub<TestSyncDO> => env.SYNC.get(env.SYNC.idFromName(name));

const isValue = (frame: Frame): boolean => frame.type === "data" || frame.type === "delta";

const open = async (relay: DurableObjectStub<TestSyncDO>): Promise<OpenSocket> => {
    const upgrade = await relay.fetch("https://relay.internal/_ws", { headers: { Upgrade: "websocket", "x-lunora-shard-binding": "SYNC" } });
    const ws = upgrade.webSocket;

    if (!ws) {
        throw new Error(`expected ws upgrade, got ${String(upgrade.status)}`);
    }

    const frames: Frame[] = [];
    const waiters = new Set<() => void>();

    ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string" || !event.data.startsWith("{")) {
            return;
        }

        frames.push(JSON.parse(event.data) as Frame);

        for (const waiter of waiters) {
            waiter();
        }
    });
    ws.accept();

    const until: OpenSocket["until"] = async (id, match, count) => {
        const found = (): Frame[] => frames.filter((frame) => frame.id === id && match(frame));

        if (found().length < count) {
            await new Promise<void>((resolve) => {
                const check = (): void => {
                    if (found().length >= count) {
                        waiters.delete(check);
                        resolve();
                    }
                };

                waiters.add(check);
            });
        }

        return found()[count - 1];
    };

    return {
        frames,
        until,
        values: async (id, count) => {
            const frame = await until(id, isValue, count);

            return frame?.data;
        },
        ws,
    };
};

const subscribe = (socket: OpenSocket, id: string, channelId = "c1"): void => {
    socket.ws.send(JSON.stringify({ id, query: { args: { channelId }, functionPath: "channel:list" }, type: "subscribe" }));
};

/** Write on the owner and drain the answer: an unread body would hold off `evictDurableObject`. */
const write = async (owner: DurableObjectStub<TestSyncDO>, id: string, channelId = "c1"): Promise<void> => {
    const response = await owner.fetch("https://owner.internal/rpc", {
        body: JSON.stringify({ args: { _id: id, channelId, text: id }, functionPath: "messages:send" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

    const body = await response.text();

    if (!response.ok) {
        throw new Error(`write failed: ${body}`);
    }
};

describe("relay live queries (workerd e2e)", () => {
    it("serves the owner's rows to a relay-held socket and follows its writes", async () => {
        expect.assertions(2);

        const owner = stub("query-room");
        const relay = stub("query-room::relay::0");

        await write(owner, "m1");
        await write(owner, "m2", "c2");

        const socket = await open(relay);

        subscribe(socket, "s1");

        await expect(socket.values("s1", 1)).resolves.toStrictEqual(["m1"]);

        await write(owner, "m3");
        await socket.values("s1", 2);

        // A fresh subscribe reads the whole list, so the check does not depend on how the update above was framed.
        subscribe(socket, "s2");

        await expect(socket.values("s2", 1)).resolves.toStrictEqual(["m1", "m3"]);

        socket.ws.close(1000, "done");
    });

    it("keeps a subscription live across an eviction of the relay, then of the owner", async () => {
        expect.assertions(3);

        const owner = stub("query-evict-room");
        const relay = stub("query-evict-room::relay::0");
        const socket = await open(relay);

        subscribe(socket, "s1");

        await expect(socket.values("s1", 1)).resolves.toStrictEqual([]);

        await evictDurableObject(relay);
        await write(owner, "m1");

        // The relay woke with no baseline to diff against, so it sends the value in full.
        await expect(socket.values("s1", 2)).resolves.toStrictEqual(["m1"]);

        await evictDurableObject(owner);
        await write(owner, "m2");
        await socket.values("s1", 3);

        subscribe(socket, "s2");

        await expect(socket.values("s2", 1)).resolves.toStrictEqual(["m1", "m2"]);

        socket.ws.close(1000, "done");
    });

    it("serves a subscribe that wakes the relay, which no request has told its binding", async () => {
        expect.assertions(1);

        const owner = stub("query-cold-relay-room");
        const relay = stub("query-cold-relay-room::relay::0");
        const socket = await open(relay);

        await write(owner, "m1");
        await evictDurableObject(relay);
        subscribe(socket, "s1");

        await expect(socket.values("s1", 1)).resolves.toStrictEqual(["m1"]);

        socket.ws.close(1000, "done");
    });

    it("updates a relay-held query when one write wakes both the owner and the relay", async () => {
        expect.assertions(1);

        const owner = stub("query-cold-pair-room");
        const relay = stub("query-cold-pair-room::relay::0");
        const socket = await open(relay);

        subscribe(socket, "s1");
        await socket.values("s1", 1);
        await evictDurableObject(relay);
        await evictDurableObject(owner);
        await write(owner, "m1");

        await expect(socket.values("s1", 2)).resolves.toStrictEqual(["m1"]);

        socket.ws.close(1000, "done");
    });

    it("stops updating an unsubscribed query while the socket's other one goes on", async () => {
        expect.assertions(1);

        const owner = stub("query-unsubscribe-room");
        const socket = await open(stub("query-unsubscribe-room::relay::0"));

        subscribe(socket, "s1");
        subscribe(socket, "s2");
        await Promise.all([socket.values("s1", 1), socket.values("s2", 1)]);

        socket.ws.send(JSON.stringify({ id: "s1", type: "unsubscribe" }));
        await socket.until("s1", (frame) => frame.type === "ack", 2);
        await write(owner, "m1");
        await socket.values("s2", 2);

        // Both are refreshed in one visit, in subscribe order: an update for `s1` would already be here.
        expect(socket.frames.filter((frame) => frame.id === "s1" && isValue(frame))).toHaveLength(1);

        socket.ws.close(1000, "done");
    });
});
