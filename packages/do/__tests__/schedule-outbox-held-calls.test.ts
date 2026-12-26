/**
 * The calls a mutation holds until its commit that are not schedules: a cancel and a queue send.
 * They sit in the same outbox and go out on the same retry ladder when the hand-off after the
 * commit fails.
 */
import type { ScheduleOutbox, SchedulerLike, SchemaLike } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, readScheduleOutboxState, runShardMigrations } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const schema: SchemaLike = { tables: { notes: { indexes: [], shape: { body: { kind: "string" } } } } };
const START = 1_700_000_000_000;
const CANCEL = "cancel:job-1";
const SEND = "queue:1";
const ADMIN_TOKEN = "s3cret-admin";

let harness: ReturnType<typeof createSqliteExec>;
/** What reached the scheduler and the queue, in order. */
let log: unknown[];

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
    public cancelFails = false;

    public hasScheduler = true;

    public outbox(): ScheduleOutbox {
        return this.scheduleOutbox();
    }

    public async poll(): Promise<number | undefined> {
        return this.pollScheduleOutbox();
    }

    // eslint-disable-next-line class-methods-use-this -- this shard exercises only the outbox; RPC is unused.
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({ ok: true });
    }

    protected override scheduleOutboxScheduler(): SchedulerLike | undefined {
        return this.hasScheduler
            ? ({
                  cancel: (id: string) => {
                      if (this.cancelFails) {
                          return Promise.reject(new Error("scheduler unreachable"));
                      }

                      log.push({ cancel: id });

                      return Promise.resolve({ cancelled: true });
                  },
                  runAt: (_when: number, target: string) => {
                      log.push({ schedule: target });

                      return Promise.resolve("job");
                  },
              } as unknown as SchedulerLike)
            : undefined;
    }
}

const queue = {
    send: (body: unknown, options: unknown) => {
        log.push({ body, options });

        return Promise.resolve();
    },
    sendBatch: (messages: unknown, options: unknown) => {
        log.push({ messages, options });

        return Promise.resolve();
    },
};

const recordCancel = (shard: OutboxShard): string | undefined =>
    shard.outbox().record(CANCEL, { args: {}, options: undefined, target: "job-1", when: Date.now() });

const recordSchedule = (shard: OutboxShard): string | undefined =>
    shard.outbox().record("job-1", { args: {}, options: undefined, target: "jobs:run", when: Date.now() });

const recordSend = (shard: OutboxShard, args: unknown, options?: Record<string, unknown>): string | undefined =>
    shard.outbox().record(SEND, { args, options, target: "QUEUE_JOBS", when: Date.now() });

const one = { batch: false, messages: [{ body: { n: 1 } }] };

const parked = (id: string): boolean | undefined => readScheduleOutboxState(harness.sql, id)?.parked;

describe("schedule outbox — held cancels and queue sends", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: START });
        vi.spyOn(console, "warn").mockImplementation(() => {});
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
        log = [];
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        harness.close();
    });

    it("sends a message whose hand-off never ran, with the delay it has left", async () => {
        expect.assertions(2);

        const shard = new OutboxShard(makeState(), { QUEUE_JOBS: queue });

        recordSend(shard, one, { delaySeconds: 60 });
        vi.setSystemTime(START + 45_000);
        await shard.poll();

        expect(log).toStrictEqual([{ body: { n: 1 }, options: { delaySeconds: 15 } }]);
        expect(parked(SEND)).toBeUndefined();
    });

    it("sends a stored batch as a batch, each message's own delay shortened too", async () => {
        expect.assertions(1);

        const shard = new OutboxShard(makeState(), { QUEUE_JOBS: queue });

        recordSend(shard, { batch: true, messages: [{ body: 1, delaySeconds: 10 }, { body: 2 }] });
        vi.setSystemTime(START + 30_000);
        await shard.poll();

        expect(log).toStrictEqual([{ messages: [{ body: 1, delaySeconds: 0 }, { body: 2 }], options: undefined }]);
    });

    it("needs no scheduler to keep and retry a queue send", async () => {
        expect.assertions(3);

        const shard = new OutboxShard(makeState(), { QUEUE_JOBS: queue });

        shard.hasScheduler = false;

        const token = recordSend(shard, one);

        await expect(shard.outbox().handOff?.(SEND, () => Promise.reject(new Error("queue unavailable")), token)).resolves.toBeUndefined();
        expect(parked(SEND)).toBe(false);

        await shard.poll();

        expect(log).toHaveLength(1);
    });

    it("parks a send whose queue binding is gone", async () => {
        expect.assertions(1);

        const shard = new OutboxShard(makeState(), {});

        recordSend(shard, one);
        await shard.poll();

        expect(parked(SEND)).toBe(true);
    });

    it("retries a cancel, and keeps a schedule under the same id behind it", async () => {
        expect.assertions(4);

        const shard = new OutboxShard(makeState(), {});

        shard.cancelFails = true;

        const cancel = recordCancel(shard);
        const schedule = recordSchedule(shard);
        const run = vi.fn<() => Promise<void>>(() => Promise.resolve());

        await shard.outbox().handOff?.(CANCEL, () => Promise.reject(new Error("scheduler unreachable")), cancel);
        await shard.outbox().handOff?.("job-1", run, schedule);
        await shard.poll();

        // Sent now, the replacement would be refused as a duplicate, or taken out by the cancel that follows it.
        expect(run).not.toHaveBeenCalled();
        expect(log).toStrictEqual([]);

        shard.cancelFails = false;
        vi.setSystemTime(START + 60_000);
        await shard.poll();
        await shard.poll();

        expect(log).toStrictEqual([{ cancel: "job-1" }, { schedule: "jobs:run" }]);
        expect(parked("job-1")).toBeUndefined();
    });

    it("drops a held send for an operator without asking the scheduler to cancel anything", async () => {
        expect.assertions(3);

        const shard = new OutboxShard(makeState(), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, QUEUE_JOBS: queue });

        recordSend(shard, one);

        const response = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: { id: SEND }, functionPath: ADMIN_FUNCTIONS.dropOutboxEntry }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
        );

        await expect(response.json()).resolves.toStrictEqual({ result: { dropped: true } });
        expect(parked(SEND)).toBeUndefined();
        expect(log).toStrictEqual([]);
    });
});
