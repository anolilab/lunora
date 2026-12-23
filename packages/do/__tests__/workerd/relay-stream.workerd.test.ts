import { env, evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { TestSyncDO } from "./test-worker";

/**
 * A stream started by a socket on a RELAY, against real Durable Objects: the owner runs it and the relay reads its frames from a
 * response body that stays open. What only workerd can show is how that body behaves between two DOs: that a cancel reaches a quiet
 * producer, that an unread body holds one back, and what the relay sees when the owner dies.
 */

interface Frame {
    data?: unknown;
    error?: { code: string };
    generation?: number;
    id?: string;
    seq?: number;
    type: string;
}

const stub = (name: string): DurableObjectStub<TestSyncDO> => env.SYNC.get(env.SYNC.idFromName(name));

const open = async (
    holder: DurableObjectStub<TestSyncDO>,
): Promise<{ frames: Frame[]; until: (id: string, type: string, count?: number) => Promise<Frame | undefined>; ws: WebSocket }> => {
    const upgrade = await holder.fetch("https://shard.internal/_ws", { headers: { Upgrade: "websocket", "x-lunora-shard-binding": "SYNC" } });
    const ws = upgrade.webSocket;

    if (!ws) {
        throw new Error(`expected ws upgrade, got ${String(upgrade.status)}`);
    }

    const frames: Frame[] = [];
    const waiters = new Set<() => void>();

    ws.addEventListener("message", (event) => {
        if (typeof event.data === "string" && event.data.startsWith("{")) {
            frames.push(JSON.parse(event.data) as Frame);

            for (const waiter of waiters) {
                waiter();
            }
        }
    });
    ws.accept();

    return {
        frames,
        until: async (id, type, count = 1) => {
            const found = (): Frame[] => frames.filter((frame) => frame.id === id && frame.type === type);

            await new Promise<void>((resolve) => {
                const check = (): void => {
                    if (found().length >= count) {
                        waiters.delete(check);
                        resolve();
                    }
                };

                waiters.add(check);
                check();
            });

            return found()[count - 1];
        },
        ws,
    };
};

const stream = (ws: WebSocket, id: string, functionPath: string, resume: { generation?: number; sinceChunk?: number } = {}): void => {
    ws.send(JSON.stringify({ id, query: { args: { channelId: "c1" }, functionPath }, type: "stream", ...resume }));
};

const write = async (owner: DurableObjectStub<TestSyncDO>, id: string): Promise<void> => {
    const response = await owner.fetch("https://owner.internal/rpc", {
        body: JSON.stringify({ args: { _id: id, channelId: "c1", text: id }, functionPath: "messages:send" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

    await response.text();
};

describe("relay streams (workerd e2e)", () => {
    it("streams the owner's rows, and a cancel reaches the owner's quiet handler", async () => {
        expect.assertions(4);

        const owner = stub("stream-room");
        const relay = stub("stream-room::relay::0");

        await write(owner, "m1");
        await write(owner, "m2");

        const socket = await open(relay);

        stream(socket.ws, "s1", "rows:tail");
        await socket.until("s1", "chunk", 2);

        expect(socket.frames.filter((frame) => frame.type === "chunk").map((frame) => frame.data)).toStrictEqual(["m1", "m2"]);
        await expect(owner.streamState()).resolves.toMatchObject({ open: true });

        socket.ws.send(JSON.stringify({ id: "s1", type: "unsubscribe" }));

        await expect(owner.streamAborted()).resolves.toBe("rows:tail");
        await expect(owner.streamState()).resolves.toMatchObject({ open: false });

        socket.ws.close(1000, "done");
    });

    it("cancels on the owner when the relay-held socket closes", async () => {
        expect.assertions(1);

        const owner = stub("stream-close-room");

        await write(owner, "m1");

        const socket = await open(stub("stream-close-room::relay::0"));

        stream(socket.ws, "s1", "rows:tail");
        await socket.until("s1", "chunk");
        socket.ws.close(1000, "done");

        await expect(owner.streamAborted()).resolves.toBe("rows:tail");
    });

    it("holds back a handler whose body nobody reads", async () => {
        expect.assertions(3);

        const { flooded, status } = await runInDurableObject(stub("stream-flood-room::relay::0"), async () => {
            // A stub belongs to the DO that made it.
            const owner = stub("stream-flood-room");
            const { RELAY_SIGNATURE_HEADER, signSiblingBody } = await import("@lunora/shard-engine");
            const body = JSON.stringify({ args: {}, functionPath: "flood:tail", socket: { connectionId: "c" }, streamId: "s1", type: "relay_stream_open" });
            const response = await owner.fetch("https://owner.internal/_lunora/relay", {
                body,
                headers: { [RELAY_SIGNATURE_HEADER]: await signSiblingBody((env as unknown as { LUNORA_RELAY_SECRET: string }).LUNORA_RELAY_SECRET, body) },
                method: "POST",
            });
            const reader = response.body?.getReader();

            await reader?.read();

            // Two calls later the owner has run everything it could without another read.
            await owner.streamState();

            const { flooded: produced } = await owner.streamState();

            await reader?.cancel();

            return { flooded: produced, status: response.status };
        });

        // 64 KiB on the owner, and what the runtime's own pipe took. Without the bound this handler never yields the thread.
        expect(status).toBe(200);
        expect(flooded).toBeGreaterThan(0);
        expect(flooded).toBeLessThanOrEqual(32);
    });

    it("reports a durable run that died with the owner, and keeps the chunks the client had", async () => {
        expect.assertions(3);

        const owner = stub("stream-abort-room");

        await write(owner, "m1");

        const socket = await open(stub("stream-abort-room::relay::0"));

        stream(socket.ws, "s1", "durable:tail");
        stream(socket.ws, "s2", "rows:tail");
        await Promise.all([socket.until("s1", "chunk"), socket.until("s2", "chunk")]);

        await runInDurableObject(owner, (_instance, state) => {
            state.abort("restarted");
        }).catch(() => undefined);

        const [durable, ephemeral] = await Promise.all([socket.until("s1", "error"), socket.until("s2", "error")]);

        expect(durable?.error?.code).toBe("STREAM_INTERRUPTED");
        expect(ephemeral?.error?.code).toBe("SHARD_UNAVAILABLE");
        expect(socket.frames.filter((frame) => frame.id === "s1" && frame.type === "chunk")).toHaveLength(1);

        socket.ws.close(1000, "done");
    });

    it("closes the client's socket and cancels on the owner when the relay dies", async () => {
        expect.assertions(2);

        const owner = stub("stream-relay-abort-room");
        const relay = stub("stream-relay-abort-room::relay::0");

        await write(owner, "m1");

        const socket = await open(relay);
        const closed = new Promise<number>((resolve) => {
            socket.ws.addEventListener("close", (event) => {
                resolve(event.code);
            });
        });

        stream(socket.ws, "s1", "rows:tail");
        await socket.until("s1", "chunk");
        await runInDurableObject(relay, (_instance, state) => {
            state.abort("restarted");
        }).catch(() => undefined);

        // The close is what has the client reconnect, and resume a durable run.
        await expect(closed).resolves.toBe(1006);
        await expect(owner.streamAborted()).resolves.toBe("rows:tail");
    });

    it("starts a stream on a relay and an owner that were both evicted", async () => {
        expect.assertions(1);

        const owner = stub("stream-cold-room");
        const relay = stub("stream-cold-room::relay::0");

        await write(owner, "m1");

        const socket = await open(relay);

        await evictDurableObject(relay);
        await evictDurableObject(owner);
        stream(socket.ws, "s1", "rows:tail");

        await expect(socket.until("s1", "chunk")).resolves.toMatchObject({ data: "m1" });

        socket.ws.close(1000, "done");
    });

    it("resumes a live durable run from another relay", async () => {
        expect.assertions(2);

        const owner = stub("stream-resume-room");

        await write(owner, "m1");
        await write(owner, "m2");

        const connect = async (relay: string) => {
            const socket = await open(stub(`stream-resume-room::relay::${relay}`));

            // An anonymous caller is its client id, which is what lets it find its own run again.
            socket.ws.send(JSON.stringify({ clientId: "client-1", id: "c", type: "connect" }));
            return socket;
        };
        const first = await connect("0");

        stream(first.ws, "s1", "durable:tail");

        const chunk = await first.until("s1", "chunk", 2);

        first.ws.close(1000, "reload");

        const second = await connect("1");

        stream(second.ws, "s1", "durable:tail", { generation: chunk?.generation, sinceChunk: 1 });

        await expect(second.until("s1", "chunk")).resolves.toMatchObject({ data: "m2", generation: chunk?.generation, seq: 2 });
        expect(second.frames.filter((frame) => frame.type === "chunk")).toHaveLength(1);

        second.ws.close(1000, "done");
    });
});
