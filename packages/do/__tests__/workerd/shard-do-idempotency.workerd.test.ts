/**
 * Concurrent mutation replay against the REAL `state.blockConcurrencyWhile`. `ShardDO.fetch`'s `ShardHost.runSerialized`
 * span nests a second `blockConcurrencyWhile` inside the first (`handleRpc` → `runInTransaction`), and the double in
 * `__tests__/shard-do.idempotency.test.ts` only assumes how workerd treats that: a wrong model passes there while
 * production deadlocks a shard.
 *
 * `TestCounterDO` calls `commitMutationBookkeeping` inside its own transaction, the shape generated mutation
 * `handleRpc` branches use, so the dedup row commits with the write through the real gate.
 */
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { TestCounterDO } from "./test-worker";

const newStub = (name: string): DurableObjectStub<TestCounterDO> => {
    const id = env.COUNTER.idFromName(name);

    return env.COUNTER.get(id);
};

const mutationRequest = (mutationId: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath: "counter:bump" }),
        headers: { "content-type": "application/json", "x-lunora-mutation-id": mutationId, "x-lunora-userid": "u1" },
        method: "POST",
    });

describe("shardDO mutation-replay dedup under real blockConcurrencyWhile (workerd)", () => {
    // Explicit timeouts: a re-entrant-gate deadlock must fail as a timeout, not run forever.
    it("runs the handler exactly once when the same mutation id is dispatched concurrently", async () => {
        expect.assertions(2);

        const stub = newStub("counter-same-id");

        const [first, second] = await Promise.all([stub.fetch(mutationRequest("m-1")), stub.fetch(mutationRequest("m-1"))]);
        const [firstBody, secondBody] = await Promise.all([first.json(), second.json()]);

        expect(firstBody).toEqual({ result: { runs: 1 } });
        expect(secondBody).toEqual({ result: { runs: 1 } });
    }, 5000);

    it("still runs both handlers when DIFFERENT mutation ids are dispatched concurrently (no over-serialization)", async () => {
        expect.assertions(2);

        const stub = newStub("counter-different-ids");

        const [first, second] = await Promise.all([stub.fetch(mutationRequest("m-1")), stub.fetch(mutationRequest("m-2"))]);
        const results = await Promise.all([first.json(), second.json()]);

        expect(results).toContainEqual({ result: { runs: 1 } });
        expect(results).toContainEqual({ result: { runs: 2 } });
    }, 5000);
});
