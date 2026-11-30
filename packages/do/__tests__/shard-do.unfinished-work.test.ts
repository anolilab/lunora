import { describe, expect, it } from "vitest";

import { ShardDO } from "../src/shard-do";

class LiveShard extends ShardDO {
    public defer(work: () => Promise<void>): Promise<void> {
        return this.deferAfterCommit(work);
    }

    // eslint-disable-next-line class-methods-use-this -- abstract stub; the live path never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }
}

/** A promise the test settles by hand. */
const deferred = (): { promise: Promise<void>; reject: (error: Error) => void; resolve: () => void } => {
    let settle: () => void = () => {};
    let fail: (error: Error) => void = () => {};
    const promise = new Promise<void>((resolve, reject) => {
        settle = resolve;
        fail = reject;
    });

    return { promise, reject: fail, resolve: settle };
};

const makeShard = (): LiveShard => new LiveShard({ acceptWebSocket() {}, getWebSockets: () => [], storage: { sql: {} } }, {});

const connect = async (shard: LiveShard, signal?: AbortSignal): Promise<Response> =>
    shard.fetch(new Request("https://x/_lunora/live/connect", { method: "GET", signal }));

describe("shardDO.hasUnfinishedWork", () => {
    it("answers true while an after-commit hook runs and false once it resolves", async () => {
        expect.assertions(2);

        const shard = makeShard();
        const hook = deferred();
        const done = shard.defer(async () => hook.promise);

        expect(shard.hasUnfinishedWork()).toBe(true);

        hook.resolve();
        await done;

        expect(shard.hasUnfinishedWork()).toBe(false);
    });

    it("answers false once an after-commit hook rejects", async () => {
        expect.assertions(3);

        const shard = makeShard();
        const hook = deferred();
        const done = shard.defer(async () => hook.promise);

        expect(shard.hasUnfinishedWork()).toBe(true);

        hook.reject(new Error("projection refused"));

        await expect(done).rejects.toThrow("projection refused");
        expect(shard.hasUnfinishedWork()).toBe(false);
    });

    it("answers false before any live stream is opened", () => {
        expect.assertions(1);

        expect(makeShard().hasUnfinishedWork()).toBe(false);
    });

    it("answers true while a live stream is open and false once the client cancels it", async () => {
        expect.assertions(2);

        const shard = makeShard();
        const response = await connect(shard);

        expect(shard.hasUnfinishedWork()).toBe(true);

        await response.body?.cancel();

        expect(shard.hasUnfinishedWork()).toBe(false);
    });

    it("answers false once the server closes the stream", async () => {
        expect.assertions(3);

        const shard = makeShard();
        const controller = new AbortController();
        const response = await connect(shard, controller.signal);
        const reader = response.body?.getReader();

        expect(shard.hasUnfinishedWork()).toBe(true);

        // The peer went away: the shard ends the body itself, with no cancel from the reader.
        controller.abort();

        expect(shard.hasUnfinishedWork()).toBe(false);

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

        expect(shard.hasUnfinishedWork()).toBe(true);

        await second.body?.cancel();

        expect(shard.hasUnfinishedWork()).toBe(false);
    });
});
