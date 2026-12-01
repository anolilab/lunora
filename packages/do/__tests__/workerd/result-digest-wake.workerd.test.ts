/**
 * The first re-run of each live query after a hibernation wake, against the real runtime.
 *
 * Eviction drops the in-memory diff baselines, so every restored subscription re-runs on the first
 * `messages` write. Each socket's attachment keeps a digest of the result its client holds, and a
 * re-run whose result matches it is answered `settled` instead of with the full snapshot again.
 *
 * `channel:list` lives on `ConcreteSyncShard` in `./test-worker.ts`. Every RPC body is drained
 * before an eviction (see `eviction.workerd.test.ts`).
 */
import { env, evictDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { TestSyncDO } from "./test-worker";

interface Frame {
    data?: unknown;
    id?: string;
    type: string;
}

interface Client {
    received: Frame[];
    socket: WebSocket;
}

const SOCKETS = 20;
const CHANNELS = ["ch0", "ch1", "ch2", "ch3", "ch4"];

const newStub = (name: string): DurableObjectStub<TestSyncDO> => env.SYNC.get(env.SYNC.idFromName(name));

const waitFor = async (predicate: () => boolean, timeoutMs = 5000): Promise<void> => {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        if (predicate()) {
            return;
        }

        // eslint-disable-next-line no-await-in-loop -- polling loop must wait between predicate checks
        await new Promise((resolve) => {
            setTimeout(resolve, 10);
        });
    }

    throw new Error("waitFor timed out");
};

const send = async (stub: DurableObjectStub<TestSyncDO>, args: Record<string, unknown>): Promise<void> => {
    const response = await stub.fetch("https://sync.internal/rpc", {
        body: JSON.stringify({ args, functionPath: "messages:send" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

    // Drained either way: an unread body would hold the eviction that follows.
    const body = await response.text();

    if (response.status !== 200) {
        throw new Error(`messages:send failed with ${String(response.status)}: ${body}`);
    }
};

const openClient = async (stub: DurableObjectStub<TestSyncDO>): Promise<Client> => {
    const upgrade = await stub.fetch("https://sync.internal/_ws", { headers: { Upgrade: "websocket" } });

    if (!upgrade.webSocket) {
        throw new Error(`expected websocket upgrade, got status ${String(upgrade.status)}`);
    }

    const socket = upgrade.webSocket;
    const received: Frame[] = [];

    socket.addEventListener("message", (event) => {
        if (typeof event.data === "string") {
            received.push(JSON.parse(event.data) as Frame);
        }
    });
    socket.accept();

    return { received, socket };
};

const count = (clients: Client[], types: string[], id?: string): number =>
    clients.reduce((sum, client) => sum + client.received.filter((frame) => types.includes(frame.type) && (id === undefined || frame.id === id)).length, 0);

/** 20 sockets with one `channel:list` subscription per channel each, seeded, then evicted. */
const subscribeAllAndEvict = async (name: string): Promise<{ clients: Client[]; stub: DurableObjectStub<TestSyncDO> }> => {
    const stub = newStub(name);

    for (const channelId of CHANNELS) {
        // eslint-disable-next-line no-await-in-loop -- seed rows in order; `by_text` is unique
        await send(stub, { _id: `seed-${channelId}`, channelId, text: `${name}-seed-${channelId}` });
    }

    const clients: Client[] = [];

    for (let index = 0; index < SOCKETS; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- sockets open one at a time
        const client = await openClient(stub);

        for (const channelId of CHANNELS) {
            client.socket.send(JSON.stringify({ id: `sub-${channelId}`, query: { args: { channelId }, functionPath: "channel:list" }, type: "subscribe" }));
        }

        clients.push(client);
    }

    await waitFor(() => count(clients, ["data"]) === SOCKETS * CHANNELS.length);

    for (const client of clients) {
        client.received.length = 0;
    }

    await evictDurableObject(stub);

    return { clients, stub };
};

describe("result digests across an eviction (workerd)", () => {
    it("settles every re-run after a wake when a write changed none of their results", async () => {
        expect.assertions(3);

        const { clients, stub } = await subscribeAllAndEvict("digest-unchanged");

        await send(stub, { _id: "outside", channelId: "elsewhere", text: "digest-unchanged-outside" });
        await waitFor(() => count(clients, ["settled"]) === SOCKETS * CHANNELS.length);

        expect(count(clients, ["data", "delta"])).toBe(0);
        expect(count(clients, ["settled"])).toBe(SOCKETS * CHANNELS.length);
        expect(clients.every((client) => CHANNELS.every((channelId) => count([client], ["settled"], `sub-${channelId}`) === 1))).toBe(true);

        for (const client of clients) {
            client.socket.close(1000, "done");
        }
    });

    it("sends the snapshot only to the subscriptions whose result the write changed", async () => {
        expect.assertions(3);

        const { clients, stub } = await subscribeAllAndEvict("digest-changed");

        await send(stub, { _id: "inside", channelId: "ch2", text: "digest-changed-inside" });
        await waitFor(() => count(clients, ["data", "delta", "settled"]) === SOCKETS * CHANNELS.length);

        expect(count(clients, ["data", "delta"])).toBe(SOCKETS);
        expect(count(clients, ["data", "delta"], "sub-ch2")).toBe(SOCKETS);
        expect(count(clients, ["settled"])).toBe(SOCKETS * (CHANNELS.length - 1));

        for (const client of clients) {
            client.socket.close(1000, "done");
        }
    });
});
