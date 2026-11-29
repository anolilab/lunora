import { describe, expect, it } from "vitest";

import { ShardDO } from "../src/shard-do";

class LiveShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; the live path never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }
}

const makeShard = (): LiveShard => new LiveShard({ acceptWebSocket() {}, getWebSockets: () => [], storage: { sql: {} } }, {});

const connect = async (shard: LiveShard, signal?: AbortSignal): Promise<Response> =>
    shard.fetch(new Request("https://x/_lunora/live/connect", { method: "GET", signal }));

describe("shardDO.hasOpenStreams", () => {
    it("answers false before any live stream is opened", () => {
        expect.assertions(1);

        expect(makeShard().hasOpenStreams()).toBe(false);
    });

    it("answers true while a live stream is open and false once the client cancels it", async () => {
        expect.assertions(2);

        const shard = makeShard();
        const response = await connect(shard);

        expect(shard.hasOpenStreams()).toBe(true);

        await response.body?.cancel();

        expect(shard.hasOpenStreams()).toBe(false);
    });

    it("answers false once the server closes the stream", async () => {
        expect.assertions(3);

        const shard = makeShard();
        const controller = new AbortController();
        const response = await connect(shard, controller.signal);
        const reader = response.body?.getReader();

        expect(shard.hasOpenStreams()).toBe(true);

        // The peer went away: the shard ends the body itself, with no cancel from the reader.
        controller.abort();

        expect(shard.hasOpenStreams()).toBe(false);

        // The opening comment, then the end the server wrote.
        await reader?.read();

        await expect(reader?.read()).resolves.toStrictEqual({ done: true, value: undefined });
    });

    it("counts each open stream until the last one ends", async () => {
        expect.assertions(2);

        const shard = makeShard();
        const first = await connect(shard);
        const second = await connect(shard);

        await first.body?.cancel();

        expect(shard.hasOpenStreams()).toBe(true);

        await second.body?.cancel();

        expect(shard.hasOpenStreams()).toBe(false);
    });
});
