/**
 * The guarantee behind "Fence a write against global state" in
 * `apps/docs/src/content/docs/concepts/occ.mdx`: a mutation holds the shard's
 * gate across its own I/O, so a mutation that closes a fence on the shard runs
 * either after a concurrent write has finished or before it reads the fence.
 * Only that ordering is covered: a timer stands in for the `.global()` calls.
 *
 * It needs real `workerd`: a timer opens the input gate, and only
 * `blockConcurrencyWhile` keeps the second dispatch out while the first waits.
 */
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { TestCounterDO } from "./test-worker";

const dispatch = async (stub: DurableObjectStub<TestCounterDO>, functionPath: string): Promise<string[]> => {
    const response = await stub.fetch("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json", "x-lunora-userid": "u1" },
        method: "POST",
    });
    const body = await response.json<{ result: { events: string[] } }>();

    return body.result.events;
};

describe("a shard-local fence under real workerd", () => {
    it("runs a concurrent close only after the write that passed the fence has finished, and refuses the next write", async () => {
        expect.assertions(2);

        // Calls on one stub are delivered in the order they were made, so the send enters first.
        const stub = env.COUNTER.get(env.COUNTER.idFromName("shard-fence"));
        const [, closed] = await Promise.all([dispatch(stub, "fence:send"), dispatch(stub, "fence:close")]);

        expect(closed).toStrictEqual(["send:checked", "send:written", "close"]);
        await expect(dispatch(stub, "fence:send")).resolves.toStrictEqual(["send:checked", "send:written", "close", "send:refused"]);
    });
});
