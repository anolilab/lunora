import { describe, expect, it } from "vitest";

import { emitShard } from "../src/emit";
import { dispatchMethods } from "../src/emit/shard-dispatch";

/**
 * The outbox retries through `scheduleOutboxScheduler`. Built for another shard than the live scheduler, it could hand a
 * job to another `SchedulerDO` instance, where `ctx.scheduler.cancel` on this shard would not find it.
 */
describe(dispatchMethods, () => {
    it("retries the outbox through the scheduler of the shard that holds it", () => {
        expect.assertions(1);

        expect(dispatchMethods()).toContain(
            "return config.scheduler?.((this.env ?? {}) as Record<string, unknown>, this.schedulerShardKey()) as SchedulerLike | undefined;",
        );
    });
});

describe("the scheduler of a write made outside a dispatch", () => {
    it("is built for the shard the write lands on", () => {
        expect.assertions(2);

        const shard = emitShard({ schema: { tables: [], vectorIndexes: [] } });

        // Studio edits, imports and the TTL sweep: a tenant's trigger fires here with no mutation ctx to take a scheduler from.
        expect(shard).toContain(
            "const scheduler = withDeferredSchedules((config.scheduler?.(env, this.schedulerShardKey()) ?? schedulerStub) as SchedulerLike, undefined, undefined, this.currentShardKey());",
        );
        // Every resolution names the shard; one that did not would pick the default instance and shard.
        expect(shard).not.toContain("config.scheduler?.(env)");
    });
});
