import { afterEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

/**
 * Subscribe-type frames over the real `webSocketMessage` path. A `subscribe` runs the query handler, so
 * a socket looping subscribe/unsubscribe would be an unbounded query stream; the per-socket frame bucket
 * refuses it with a typed error the client already turns into the subscriber's `onError`.
 */

interface Frame {
    code?: string;
    error?: { code?: string; retryAfterMs?: number };
    id?: string;
    type: string;
}

/** Round-trips the hibernation attachment and records sent frames. */
class FakeSocket {
    public readonly frames: Frame[] = [];

    private attachment: unknown;

    public constructor(initial?: unknown) {
        this.attachment = initial;
    }

    // eslint-disable-next-line class-methods-use-this -- stub of the socket's close
    public close(): void {}

    public deserializeAttachment(): unknown {
        return this.attachment;
    }

    public send(data: string): void {
        this.frames.push(JSON.parse(data) as Frame);
    }

    public serializeAttachment(value: unknown): void {
        this.attachment = value;
    }
}

class FrameShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; a table-only subscribe never dispatches an RPC
    public override handleRpc(_functionPath?: string, _args?: unknown): Promise<unknown> {
        return Promise.resolve({});
    }
}

const makeShard = (sockets: FakeSocket[]): FrameShard => {
    const state = {
        acceptWebSocket() {},
        getWebSockets: () => sockets,
        storage: { sql: {} },
    } as unknown as ShardDOState;

    return new FrameShard(state, {});
};

const makeSocket = (): FakeSocket => new FakeSocket({ subs: {} });

const send = async (shard: FrameShard, ws: FakeSocket, envelope: Record<string, unknown>): Promise<void> => {
    await shard.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
};

/** A table-only subscribe: an anonymous socket may send one, and it runs no function. */
const subscribe = (shard: FrameShard, ws: FakeSocket, id: string): Promise<void> => send(shard, ws, { id, query: { table: "tasks" }, type: "subscribe" });

const unsubscribe = (shard: FrameShard, ws: FakeSocket, id: string): Promise<void> => send(shard, ws, { id, type: "unsubscribe" });

const refusals = (ws: FakeSocket): Frame[] => ws.frames.filter((frame) => frame.code === "TOO_MANY_REQUESTS");

const BURST = (ShardDO as unknown as { FRAME_RATE_BURST: number }).FRAME_RATE_BURST;
const PER_SEC = (ShardDO as unknown as { FRAME_RATE_PER_SEC: number }).FRAME_RATE_PER_SEC;
const RETRY_AFTER_MS = (ShardDO as unknown as { FRAME_RATE_RETRY_AFTER_MS: number }).FRAME_RATE_RETRY_AFTER_MS;

describe("subscribe-frame rate limit", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("lets a burst within the limit through, acknowledging every frame", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        // One subscribe and one unsubscribe per iteration holds the socket at zero subscriptions,
        // so the subscription cap is never what answers.
        for (let index = 0; index < BURST; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, `sub_${String(index)}`);
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await unsubscribe(shard, ws, `sub_${String(index)}`);
        }

        expect(refusals(ws)).toHaveLength(0);
        expect(ws.frames.filter((frame) => frame.type === "ack")).toHaveLength(BURST * 2);
    });

    it("refuses a subscribe/unsubscribe flood with a typed error that names the frame", async () => {
        expect.assertions(6);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        for (let index = 0; index < BURST + 20; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, `sub_${String(index)}`);
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await unsubscribe(shard, ws, `sub_${String(index)}`);
        }

        const refused = refusals(ws);

        expect(refused).toHaveLength(20);
        expect(refused[0]?.type).toBe("error");
        expect(refused[0]?.id).toBe(`sub_${String(BURST)}`);
        expect(refused[0]?.error?.code).toBe("TOO_MANY_REQUESTS");
        expect(refused[0]?.error?.retryAfterMs).toBe(RETRY_AFTER_MS);
        // Every unsubscribe is acknowledged, and a refused subscribe is not: it never ran.
        expect(ws.frames.filter((frame) => frame.type === "ack")).toHaveLength(BURST * 2 + 20);
    });

    it("never refuses an unsubscribe, so a throttled socket can still let go of what it holds", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        await subscribe(shard, ws, "held");

        // Spend the rest of the bucket.
        for (let index = 0; index < BURST; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, `extra_${String(index)}`);
        }

        ws.frames.length = 0;
        await unsubscribe(shard, ws, "held");

        expect(refusals(ws)).toHaveLength(0);
        expect(ws.frames).toEqual([{ id: "held", type: "ack" }]);
    });

    it("refills with elapsed time", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        for (let index = 0; index < BURST; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, "same");
        }

        await subscribe(shard, ws, "same");

        expect(refusals(ws)).toHaveLength(1);

        // One second of refill is `PER_SEC` tokens, well short of the burst, so a reset to full would admit more.
        vi.setSystemTime(1_700_000_001_000);

        for (let index = 0; index < PER_SEC; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, "same");
        }

        expect(refusals(ws)).toHaveLength(1);

        await subscribe(shard, ws, "same");

        expect(refusals(ws)).toHaveLength(2);
    });

    it("keeps one socket's flood from refusing another socket", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const flooder = makeSocket();
        const bystander = makeSocket();
        const shard = makeShard([flooder, bystander]);

        for (let index = 0; index < BURST + 10; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, flooder, "same");
        }

        await subscribe(shard, bystander, "mine");

        expect(refusals(flooder)).toHaveLength(10);
        expect(bystander.frames).toEqual([{ id: "mine", type: "ack" }]);
    });

    it("meters shape_subscribe and stream frames from the same bucket", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        for (let index = 0; index < BURST; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, "same");
        }

        ws.frames.length = 0;

        await send(shard, ws, { id: "shape_1", shape: { name: "tasks" }, type: "shape_subscribe" });
        await send(shard, ws, { id: "stream_1", query: { functionPath: "tasks:feed" }, type: "stream" });

        expect(refusals(ws).map((frame) => frame.id)).toEqual(["shape_1", "stream_1"]);
        expect(refusals(ws).every((frame) => frame.error?.code === "TOO_MANY_REQUESTS")).toBe(true);
    });

    // What a client builds its retry on: the same refusal, with the hint and the frame's own id, whichever metered frame met it.
    it.each([
        ["subscribe", { id: "sub_x", query: { table: "tasks" }, type: "subscribe" }],
        ["shape_subscribe", { id: "shape_x", shape: { name: "tasks" }, type: "shape_subscribe" }],
        ["stream", { id: "stream_x", query: { functionPath: "tasks:feed" }, type: "stream" }],
        ["connect", { id: "connect", type: "connect" }],
    ] as const)("answers a refused %s with the frame's id and the retry hint, on one error frame", async (_type, frame) => {
        expect.assertions(3);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        for (let index = 0; index < BURST; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, "same");
        }

        ws.frames.length = 0;
        await send(shard, ws, frame);

        // One frame, no ack and no identity beside it: the refusal is the whole answer.
        expect(ws.frames).toHaveLength(1);
        expect(ws.frames[0]).toMatchObject({
            code: "TOO_MANY_REQUESTS",
            error: { code: "TOO_MANY_REQUESTS", retryAfterMs: RETRY_AFTER_MS },
            id: frame.id,
            type: "error",
        });
        expect(new Set(Object.keys(ws.frames[0] ?? {}))).toStrictEqual(new Set(["code", "error", "id", "type"]));
    });

    it("refuses a repeated connect past the budget without sending the identity frame", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = makeSocket();
        const shard = makeShard([ws]);

        for (let index = 0; index < BURST; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await subscribe(shard, ws, "same");
        }

        ws.frames.length = 0;

        await send(shard, ws, { id: "connect", type: "connect" });

        expect(refusals(ws).map((frame) => frame.id)).toEqual(["connect"]);
        expect(ws.frames.some((frame) => frame.type === "identity")).toBe(false);

        // Refilled, the same frame is answered as a connect.
        vi.setSystemTime(1_700_000_001_000);
        ws.frames.length = 0;

        await send(shard, ws, { id: "connect", type: "connect" });

        expect(ws.frames.some((frame) => frame.type === "identity")).toBe(true);
    });

    it("does not meter a pending socket, whose first frame proves its credential or closes it", async () => {
        expect.assertions(1);

        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);

        const ws = new FakeSocket({ authenticated: false, pendingSince: Date.now(), subs: {} });
        const shard = makeShard([ws]);

        // `connect` is the one frame a pending socket may send, so it is the one that reaches the gate; the
        // credential check answers each, never the rate-limit refusal.
        for (let index = 0; index < BURST + 5; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order on one socket
            await send(shard, ws, { id: `connect_${String(index)}`, type: "connect" });
        }

        expect(refusals(ws)).toHaveLength(0);
    });
});
