import { describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { OutboxMutation, OutboxSink } from "../src/types";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef } from "./lib/harness";

/**
 * `mutation(…, { onlineOnly: true })` with a durable `outbox` configured. The
 * outbox takes the place of the built-in queue, so an online-only write must
 * stay out of it too: refused while the connection is down, and sent live — not
 * parked behind the sink's backlog — while it is up. A normal write in the same
 * states still reaches the sink, which guards against an over-broad gate.
 */

const createOutbox = (backlog: boolean): { enqueued: OutboxMutation[]; sink: OutboxSink } => {
    const enqueued: OutboxMutation[] = [];

    return {
        enqueued,
        sink: {
            enqueue: async (mutation) => {
                enqueued.push(mutation);
            },
            pending: () => backlog,
        },
    };
};

const createClient = (outbox: OutboxSink): { client: LunoraClient; fetchSpy: ReturnType<typeof vi.fn<() => Promise<Response>>>; sockets: HarnessSocket[] } => {
    const { sockets, WebSocket } = createSocketHarness();
    const fetchSpy = vi.fn<() => Promise<Response>>(async () => Response.json({ result: { ok: true } }, { status: 200 }));
    const client = new LunoraClient({
        fetch: fetchSpy,
        heartbeatIntervalMs: 0,
        outbox,
        url: "http://app.test",
        WebSocket,
    });

    return { client, fetchSpy, sockets };
};

const connect = (client: LunoraClient, sockets: HarnessSocket[]): void => {
    client.subscribe(fnRef("todos.list"), {}, () => {});
    sockets.at(-1)?.open();
};

describe("online-only mutation with a durable outbox", () => {
    it("is refused while disconnected and never handed to the outbox", async () => {
        expect.hasAssertions();

        const { enqueued, sink } = createOutbox(false);
        const { client, fetchSpy, sockets } = createClient(sink);

        connect(client, sockets);
        sockets.at(-1)?.triggerClose();

        // The client raises this itself, so no server envelope supplies the hint; the error has to carry it.
        await expect(client.mutation(fnRef("todos.set"), { text: "KEY" }, { onlineOnly: true })).rejects.toMatchObject({
            code: "OFFLINE_NOT_QUEUED",
            hint: expect.stringContaining("issue the call again once the connection is back"),
        });

        expect(enqueued).toStrictEqual([]);
        expect(fetchSpy).not.toHaveBeenCalled();

        client.close();
    });

    it("goes out live while the outbox holds a backlog, where a normal write is parked in it", async () => {
        expect.hasAssertions();

        const { enqueued, sink } = createOutbox(true);
        const { client, fetchSpy, sockets } = createClient(sink);

        connect(client, sockets);

        await expect(client.mutation(fnRef("todos.set"), { text: "KEY" }, { onlineOnly: true })).resolves.toStrictEqual({ ok: true });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(enqueued).toStrictEqual([]);

        await client.mutation(fnRef("todos.set"), { text: "NORMAL" });

        expect(enqueued).toHaveLength(1);

        client.close();
    });

    it("leaves a normal write disconnected on the outbox path", async () => {
        expect.hasAssertions();

        const { enqueued, sink } = createOutbox(false);
        const { client, sockets } = createClient(sink);

        connect(client, sockets);
        sockets.at(-1)?.triggerClose();

        await client.mutation(fnRef("todos.set"), { text: "NORMAL" });

        expect(enqueued).toHaveLength(1);

        client.close();
    });
});
