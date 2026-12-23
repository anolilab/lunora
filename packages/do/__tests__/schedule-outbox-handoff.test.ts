import type { ScheduleOutbox, SchedulerLike, SchemaLike } from "@lunora/shard-engine";
import { runShardMigrations } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const schema: SchemaLike = { tables: { notes: { indexes: [], shape: { body: { kind: "string" } } } } };

let harness: ReturnType<typeof createSqliteExec>;
let warn: ReturnType<typeof vi.spyOn>;

const makeState = (): ShardDOState => {
    return {
        acceptWebSocket() {
            /* no sockets in this test */
        },
        getWebSockets() {
            return [];
        },
        storage: {
            getAlarm: () => null,
            setAlarm: () => Promise.resolve(),
            sql: harness.sql as unknown as ShardDOState["storage"]["sql"],
        } as ShardDOState["storage"],
    };
};

class OutboxShard extends ShardDO {
    public configured: SchedulerLike | undefined = { runAt: () => Promise.resolve("job") } as unknown as SchedulerLike;

    public outbox(): ScheduleOutbox {
        return this.scheduleOutbox();
    }

    // eslint-disable-next-line class-methods-use-this -- this shard exercises only the outbox; RPC is unused.
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({ ok: true });
    }

    protected override scheduleOutboxScheduler(): SchedulerLike | undefined {
        return this.configured;
    }
}

describe("schedule outbox — a failed post-commit hand-off", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        harness.close();
    });

    /** Take custody of one call, as the facade does inside the transaction. */
    const record = (shard: OutboxShard, target: unknown = "jobs:run"): string | undefined =>
        shard.outbox().record("job-1", { args: {}, options: undefined, target, when: 1 });

    it("says it will retry, and logs the failure", () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});
        const token = record(shard);

        expect(shard.outbox().retryLater?.("job-1", new Error("scheduler unreachable"), token)).toBe(true);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("job-1 was not handed to the scheduler: scheduler unreachable"));
    });

    it("says nothing will retry when no scheduler is configured", () => {
        expect.assertions(1);

        const shard = new OutboxShard(makeState(), {});
        const token = record(shard);

        shard.configured = undefined;

        expect(shard.outbox().retryLater?.("job-1", new Error("no scheduler"), token)).toBe(false);
    });

    it("says nothing will retry a call that another one replaced under the same id", () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});
        const replaced = record(shard);
        const kept = record(shard);

        expect(shard.outbox().retryLater?.("job-1", new Error("scheduler unreachable"), replaced)).toBe(false);
        expect(shard.outbox().retryLater?.("job-1", new Error("scheduler unreachable"), kept)).toBe(true);
    });

    it("does not claim a retry for a job an operator dropped while its hand-off was awaiting", () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});
        const token = record(shard);

        shard.outbox().forget("job-1");

        expect(shard.outbox().retryLater?.("job-1", new Error("response lost"), token)).toBe(true);
        expect(warn).not.toHaveBeenCalled();
    });

    it("refuses a target the retry loop could not read back, while the mutation can still roll back", () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});

        expect(() => record(shard, null)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
        expect(() => record(shard, { __lunoraRef: "jobs:run" })).not.toThrow();
    });
});
