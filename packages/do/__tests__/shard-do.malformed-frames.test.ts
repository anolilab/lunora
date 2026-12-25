import { describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

class FakeSocket {
    public readonly frames: any[] = [];
    public closes = 0;
    private attachment: unknown;
    public constructor(initial?: unknown) {
        this.attachment = initial;
    }
    public close(): void {
        this.closes += 1;
    }
    public deserializeAttachment(): unknown {
        return this.attachment;
    }
    public send(data: string): void {
        this.frames.push(JSON.parse(data));
    }
    public serializeAttachment(value: unknown): void {
        this.attachment = value;
    }
}

class FrameShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- test double: the handler is never reached
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }
}

const make = (ws: FakeSocket): FrameShard =>
    new FrameShard({ acceptWebSocket() {}, getWebSockets: () => [ws], storage: { sql: {} } } as unknown as ShardDOState, {});

const raw = (shard: FrameShard, ws: FakeSocket, text: string): Promise<void> => shard.webSocketMessage(ws as unknown as WebSocket, text);

describe("malformed inbound frames", () => {
    it("answers unparseable text with an error frame", async () => {
        expect.assertions(2);

        const ws = new FakeSocket({ subs: {} });
        const shard = make(ws);

        await expect(raw(shard, ws, "{nope")).resolves.toBeUndefined();
        expect(ws.frames[0]?.type).toBe("error");
    });

    describe.each(["null", "5", '"x"', "[]", "true"])("non-object frame %s", (text) => {
        it("is answered with an invalid-envelope error", async () => {
            expect.assertions(2);

            const ws = new FakeSocket({ subs: {} });
            const shard = make(ws);

            await expect(raw(shard, ws, text)).resolves.toBeUndefined();
            expect(ws.frames).toStrictEqual([{ message: "invalid envelope", type: "error" }]);
        });

        it("is refused on a pending socket without throwing", async () => {
            expect.assertions(2);

            const ws = new FakeSocket({ authenticated: false, subs: {} });
            const shard = make(ws);

            await expect(raw(shard, ws, text)).resolves.toBeUndefined();
            expect(ws.closes).toBe(1);
        });
    });

    describe.each(["subscribe", "stream"])("%s frame with a non-string functionPath", (type) => {
        const frame = JSON.stringify({ id: "a", query: { functionPath: 5 }, type });

        it("is answered with an invalid-envelope error", async () => {
            expect.assertions(2);

            const ws = new FakeSocket({ subs: {} });
            const shard = make(ws);

            await expect(raw(shard, ws, frame)).resolves.toBeUndefined();
            expect(ws.frames).toStrictEqual([{ message: "invalid envelope", type: "error" }]);
        });

        it("is refused on a pending socket", async () => {
            expect.assertions(2);

            const ws = new FakeSocket({ authenticated: false, subs: {} });
            const shard = make(ws);

            await expect(raw(shard, ws, frame)).resolves.toBeUndefined();
            expect(ws.closes).toBe(1);
        });
    });
});
