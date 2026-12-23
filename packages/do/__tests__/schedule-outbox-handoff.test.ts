import { LunoraError } from "@lunora/errors";
import type { ScheduleOutbox, SchedulerLike, SchemaLike } from "@lunora/shard-engine";
import { forgetScheduleOutbox, readScheduleOutboxState, runShardMigrations } from "@lunora/shard-engine";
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

    /** Hand the recorded call off to a scheduler that fails with `error`. */
    const handOff = async (shard: OutboxShard, token: string | undefined, error: Error, meanwhile: () => void = () => {}): Promise<void> =>
        shard.outbox().handOff?.(
            "job-1",
            () => {
                meanwhile();

                return Promise.reject(error);
            },
            token,
        );

    it.each([new Error("scheduler unreachable"), new LunoraError("ORIGIN_NOT_CONFIGURED", "scheduler unreachable")])(
        "keeps the job, logs and answers normally when a retry can deliver it (%s)",
        async (error) => {
            expect.assertions(3);

            const shard = new OutboxShard(makeState(), {});
            const token = record(shard);

            await expect(handOff(shard, token, error)).resolves.toBeUndefined();
            expect(warn).toHaveBeenCalledWith(expect.stringContaining("job-1 was not handed to the scheduler: scheduler unreachable"));
            expect(readScheduleOutboxState(harness.sql, "job-1")?.parked).toBe(false);
        },
    );

    it.each(["DUPLICATE_SCHEDULE_ID", "INVALID_INPUT", "INVALID_SCHEDULE_ID"])("raises %s, which no retry changes", async (code) => {
        expect.assertions(1);

        const shard = new OutboxShard(makeState(), {});
        const token = record(shard);

        await expect(handOff(shard, token, new LunoraError(code, "refused"))).rejects.toMatchObject({ code });
    });

    it("answers normally when the duplicate is the retry loop's own delivery of the job", async () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});
        const token = record(shard);

        // The loop delivers the due row, and releases it, while this call is still awaiting the scheduler.
        await expect(
            handOff(shard, token, new LunoraError("DUPLICATE_SCHEDULE_ID", "taken"), () => {
                forgetScheduleOutbox(harness.sql, "job-1");
            }),
        ).resolves.toBeUndefined();
        expect(warn).not.toHaveBeenCalled();
    });

    it("raises when no scheduler is configured to retry through", async () => {
        expect.assertions(1);

        const shard = new OutboxShard(makeState(), {});
        const token = record(shard);

        shard.configured = undefined;

        await expect(handOff(shard, token, new Error("no scheduler"))).rejects.toThrow("no scheduler");
    });

    it("raises for a call that another one replaced under the same id, and keeps the one that did", async () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});
        const replaced = record(shard);
        const kept = record(shard);

        await expect(handOff(shard, replaced, new Error("scheduler unreachable"))).rejects.toThrow("scheduler unreachable");
        await expect(handOff(shard, kept, new Error("scheduler unreachable"))).resolves.toBeUndefined();
    });

    it("refuses a target the retry loop could not read back, while the mutation can still roll back", () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), {});

        expect(() => record(shard, null)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
        expect(() => record(shard, { __lunoraRef: "jobs:run" })).not.toThrow();
    });
});
