/**
 * In a newest-first page every new row also moves `continueCursor`. A client that announced `pageEnvelope` gets the rows
 * as deltas with the moved fields beside them; one that did not gets the page again.
 */
import type { SocketAttachment, SubscriptionEnvelope } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { ShardDOState, SubscriptionOutcome } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

interface FakeWebSocket {
    attachment: SocketAttachment | undefined;
    close: () => void;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createFakeWebSocket = (): FakeWebSocket => {
    return {
        attachment: undefined,
        close() {},
        deserializeAttachment() {
            return this.attachment;
        },
        send(data: string) {
            this.sent.push(data);
        },
        sent: [],
        serializeAttachment(value: unknown) {
            this.attachment = value as SocketAttachment | undefined;
        },
    };
};

const createFakeState = (): ShardDOState => {
    const sockets: FakeWebSocket[] = [];

    return {
        acceptWebSocket(ws) {
            sockets.push(ws as unknown as FakeWebSocket);
        },
        getWebSockets() {
            return sockets as unknown as WebSocket[];
        },
        storage: {
            sql: {
                exec() {
                    return { one: () => undefined, toArray: () => [], [Symbol.iterator]: Array.prototype[Symbol.iterator].bind([]) };
                },
            },
        },
    };
};

class PageShard extends ShardDO {
    private result: unknown;

    public override async handleRpc(): Promise<unknown> {
        this.recordChangedTable("messages");

        return { ok: true };
    }

    public show(result: unknown): void {
        this.result = result;
    }

    public register(ws: FakeWebSocket): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment({ subs: {} });
    }

    public drive(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    public write(): Promise<Response> {
        return this.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "mutation:write" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );
    }

    protected override executeSubscription(): Promise<SubscriptionOutcome | null> {
        return Promise.resolve({ result: this.result, tables: new Set(["messages"]) });
    }
}

/** The newest 20 of `count` messages. */
const newest = (count: number): Record<string, unknown> => {
    const page = Array.from({ length: 20 }, (_, index) => {
        return { _creationTime: count - index, _id: `m${String(count - index)}`, text: "long enough that one row costs less than the page" };
    });

    return { continueCursor: `after-${String(count - 19)}`, isDone: false, page };
};

const subscribed = async (caps: string[]): Promise<{ shard: PageShard; state: ShardDOState; ws: FakeWebSocket }> => {
    const state = createFakeState();
    const shard = new PageShard(state, {});
    const ws = createFakeWebSocket();

    shard.register(ws);
    shard.show(newest(100));
    await shard.drive(ws, { caps, id: "connect", type: "connect" });
    await shard.drive(ws, { id: "s1", query: { args: {}, functionPath: "messages:list" }, type: "subscribe" });

    return { shard, state, ws };
};

/** Write a message, and return the frames the socket gets for it. */
const framesAfter = async (shard: PageShard, ws: FakeWebSocket, count: number): Promise<Record<string, unknown>[]> => {
    const before = ws.sent.length;

    shard.show(newest(count));
    await shard.write();

    return ws.sent.slice(before).map((line) => JSON.parse(line) as Record<string, unknown>);
};

describe("a page whose cursor moves with every new row", () => {
    it("reaches a client that announced pageEnvelope as row deltas, with the moved fields on the last", async () => {
        expect.assertions(2);

        const { shard, ws } = await subscribed(["pageDelta", "pageEnvelope"]);
        const frames = await framesAfter(shard, ws, 101);

        expect(frames.map(({ delta, type }) => [type, (delta as { op?: string } | undefined)?.op])).toStrictEqual([
            ["delta", "delete"],
            ["delta", "insert"],
        ]);
        expect(frames.map(({ envelope }) => envelope)).toStrictEqual([undefined, { continueCursor: "after-82", isDone: false }]);
    });

    it("reaches a client that announced pageDelta alone as the whole page", async () => {
        expect.assertions(1);

        const { shard, ws } = await subscribed(["pageDelta"]);

        await expect(framesAfter(shard, ws, 101)).resolves.toMatchObject([{ data: newest(101), type: "data" }]);
    });

    it("keeps the announced capability across a hibernation wake", async () => {
        expect.assertions(1);

        const { state, ws } = await subscribed(["pageDelta", "pageEnvelope"]);
        const woken = new PageShard(state, {});

        // The wake lost the last sent value, so the first change after it goes out whole.
        await framesAfter(woken, ws, 101);

        const frames = await framesAfter(woken, ws, 102);

        expect(frames.at(-1)).toMatchObject({ envelope: { continueCursor: "after-83", isDone: false }, type: "delta" });
    });
});
