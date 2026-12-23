import { describe, expect, it, vi } from "vitest";

import { ShardDO } from "../src/shard-do";
import { LIVE_ENV, signedControl } from "./_helpers/live-signing";

class LiveShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; the live path never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }
}

const makeShard = (): LiveShard => new LiveShard({ acceptWebSocket() {}, getWebSockets: () => [], storage: { sql: {} } }, LIVE_ENV);

const control = async (shard: LiveShard, connectionId: string): Promise<Response> =>
    shard.fetch(
        new Request(
            "https://x/_lunora/live/control",
            await signedControl({ action: "subscribe", connectionId, retention: null, stream: "s", subscriptionId: "s1", topic: "feed" }),
        ),
    );

describe("shardDO: live SSE connection teardown", () => {
    it("deregisters the subscriber when the request is aborted, without a stream cancel", async () => {
        expect.hasAssertions();

        const shard = makeShard();
        const controller = new AbortController();
        // Named, and read again below, so it outlives the abort: Node links a request to its caller's signal weakly, and
        // an abort never reaches one that was garbage-collected.
        const request = new Request("https://x/_lunora/live/connect", { method: "GET", signal: controller.signal });
        const response = await shard.fetch(request);
        const connectionId = response.headers.get("x-lunora-live-connection") ?? "";

        // An abrupt disconnect: the runtime aborts the request's signal; nobody cancels the body.
        const before = await control(shard, connectionId);

        expect(before.status).not.toBe(404);

        controller.abort();

        // The deregistration runs when the abort is processed, which a control call (it signs first) may reach early.
        await vi.waitFor(async () => {
            const after = await control(shard, connectionId);

            expect(after.status).toBe(404);
        });

        expect(request.signal.aborted).toBe(true);
    });
});
