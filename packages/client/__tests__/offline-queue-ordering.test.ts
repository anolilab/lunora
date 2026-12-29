import { describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { createInMemoryPersistence } from "../src/persistence";
import { createSocketHarness, fnRef } from "./lib/harness";

/**
 * FIFO across the offline queue and the live socket. A queued write can be HELD at flush time
 * (`replayGateVerdict` returns `"hold"` while a sticky subject labels an unconfirmed credential), and a
 * held queue leaves no entry in `offlineFlushes` for `mutation()`'s ordering barrier to wait on.
 *
 * These check that a live write goes out directly when nothing is queued for the shard, and that a
 * durable replay re-entering under its original mutation id is sent rather than re-queued.
 */

const settle = async (): Promise<void> => {
    for (let index = 0; index < 8; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- intentional sequential drain of promise ticks
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
    }
};

/** Every write marker the server saw, in the order the requests reached it. */
const MARKERS = /LIVE|REPLAYED/g;

/**
 * Records the order the server observed across both replay transports — the
 * single-call `/rpc` path and the batched `/_lunora/rpc-batch` path. Scanning
 * the raw body keeps the assertion on the ORDER rather than on either path's
 * envelope shape.
 */
const createServer = (): { fetch: typeof fetch; observed: string[] } => {
    const observed: string[] = [];

    const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url, init) => {
        // The session probe the hold path re-issues — keep it failing so the
        // subject stays unconfirmed and the queue stays held.
        if (url.includes("get-session")) {
            return Response.json({ error: "nope" }, { status: 401 });
        }

        const raw = typeof init?.body === "string" ? init.body : "{}";

        for (const match of raw.matchAll(MARKERS)) {
            observed.push(match[0]);
        }

        const body = JSON.parse(raw) as { calls?: unknown[] };

        if (body.calls) {
            return Response.json(
                {
                    results: body.calls.map((_, id) => {
                        return { body: { result: { ok: true } }, id };
                    }),
                },
                { status: 200 },
            );
        }

        return Response.json({ result: { ok: true } }, { status: 200 });
    });

    return { fetch: fetchImpl as unknown as typeof fetch, observed };
};

describe("offline queue ordering vs a live mutation", () => {
    it("still sends a live write directly when nothing is queued for the shard", async () => {
        expect.hasAssertions();

        const { sockets, WebSocket } = createSocketHarness();
        const server = createServer();
        const client = new LunoraClient({
            fetch: server.fetch,
            heartbeatIntervalMs: 0,
            offlineQueue: { queueBeforeFirstConnect: true },
            persistence: createInMemoryPersistence(),
            url: "http://app.test",
            WebSocket,
        });

        client.setAuthToken("jwt-1", "user-1");
        client.subscribe(fnRef("todos.list"), {}, () => {});
        sockets.at(-1)?.open();
        await settle();

        await client.mutation(fnRef("todos.set"), { text: "LIVE" });

        expect(server.observed).toStrictEqual(["LIVE"]);
    });

    it("does not re-queue a durable replay that re-enters with its original mutation id", async () => {
        expect.hasAssertions();

        const { sockets, WebSocket } = createSocketHarness();
        const server = createServer();
        const client = new LunoraClient({
            fetch: server.fetch,
            heartbeatIntervalMs: 0,
            offlineQueue: { queueBeforeFirstConnect: true },
            persistence: createInMemoryPersistence(),
            url: "http://app.test",
            WebSocket,
        });

        client.setAuthToken("jwt-1", "user-1");
        client.subscribe(fnRef("todos.list"), {}, () => {});

        const held = client.mutation(fnRef("todos.set"), { text: "HELD" });

        held.catch(() => undefined);
        await settle();

        client.setAuthToken("jwt-2", "jwt-2");
        sockets.at(-1)?.open();
        await settle();

        // The `@lunora/db` outbox replays by calling back into `mutation()` with
        // the write's original key and its pinned baseline. It is already
        // durable — the gate must let it through rather than loop it back into
        // the queue it is draining.
        await client.mutation(fnRef("todos.set"), { text: "REPLAYED" }, { mutationId: "outbox:1", replayBaseline: null });

        expect(server.observed).toStrictEqual(["REPLAYED"]);
    });
});
