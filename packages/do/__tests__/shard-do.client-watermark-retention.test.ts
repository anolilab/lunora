import { runShardMigrations } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `__client_watermark` retention over the real dispatch path. A custom-mutator
 * push carries no mutation id, so nothing but the watermark path itself can
 * sweep the table; and a client whose row was swept must be able to carry on
 * from the watermark it was last confirmed instead of halting on a gap.
 */

class CountingMutatorShard extends ShardDO {
    public runs = 0;

    public override handleRpc(): Promise<unknown> {
        return this.runInTransaction(() => {
            this.runs += 1;

            const result = { runs: this.runs };

            this.commitMutationBookkeeping(result);

            return result;
        });
    }

    // eslint-disable-next-line class-methods-use-this -- test stub override: classifies by `functionPath` alone, no instance state.
    protected override isCustomMutator(functionPath: string): boolean {
        return functionPath === "messages:sendMutator";
    }
}

const DAY_MS = 86_400_000;
const START = Date.parse("2026-01-01T00:00:00Z");

const makeState = (database: ReturnType<typeof createSqliteExec>): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

const push = (clientId: string, seq: number, clientWatermark?: number): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath: "messages:sendMutator" }),
        headers: {
            "content-type": "application/json",
            "x-lunora-client-id": clientId,
            "x-lunora-client-seq": String(seq),
            ...(clientWatermark === undefined ? {} : { "x-lunora-client-watermark": String(clientWatermark) }),
        },
        method: "POST",
    });

describe("shardDO __client_watermark retention", () => {
    let database: ReturnType<typeof createSqliteExec>;
    let shard: CountingMutatorShard;

    const rowCount = (): number => (database.sql.exec("SELECT COUNT(*) AS n FROM __client_watermark").toArray()[0] as { n: number }).n;

    const storedWatermark = (clientId: string): number | undefined =>
        (
            database.sql.exec("SELECT last_mutation_id FROM __client_watermark WHERE client_id = ?", clientId).toArray()[0] as
                | { last_mutation_id: number }
                | undefined
        )?.last_mutation_id;

    const at = (offsetMs: number): void => {
        vi.setSystemTime(new Date(START + offsetMs));
    };

    /** Three applied pushes from `returning`, then a sweep, run by another client's push, that drops its row. */
    const sweepAfterThreePushes = async (): Promise<void> => {
        at(0);

        for (let seq = 1; seq <= 3; seq += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential by design: each push must land before the next is classified
            await shard.fetch(push("returning", seq, seq - 1));
        }

        at(31 * DAY_MS);
        await shard.fetch(push("sweeper", 1, 0));

        expect(storedWatermark("returning")).toBeUndefined();
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        database = createSqliteExec();
        runShardMigrations(database.sql, messagesSchema, { cdc: true });
        shard = new CountingMutatorShard(makeState(database), {});
    });

    afterEach(() => {
        database.close();
        vi.useRealTimers();
    });

    it("sweeps the rows of clients not seen within the retention window", async () => {
        expect.assertions(2);

        at(0);

        // Fifty sessions that each pushed once and never came back.
        for (let index = 0; index < 50; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential by design: each push must land before the next is classified
            await shard.fetch(push(`client-${String(index)}`, 1));
        }

        expect(rowCount()).toBe(50);

        at(31 * DAY_MS);
        await shard.fetch(push("client-live", 1));

        expect(rowCount()).toBe(1);
    });

    it("sweeps a large backlog a bounded batch at a time, on the pushes that follow", async () => {
        expect.assertions(2);

        at(0);
        database.sql.exec(
            "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000) INSERT INTO __client_watermark (identity, client_id, last_mutation_id, last_seen_at) SELECT '', 'dead-' || i, 1, 0 FROM n",
        );

        at(31 * DAY_MS);
        await shard.fetch(push("live-0", 1));

        // Not the whole backlog in the one push that met it: two sweeps at most.
        expect(rowCount()).toBeGreaterThanOrEqual(3001 - 1000);

        // Nor an hour per batch: the pushes right after it finish the job.
        for (let index = 1; index <= 3; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential by design: each push must land before the next is classified
            await shard.fetch(push(`live-${String(index)}`, 1));
        }

        expect(rowCount()).toBe(4);
    });

    it("keeps the row of a client whose replays keep reaching the shard", async () => {
        expect.assertions(2);

        at(0);
        await shard.fetch(push("replaying", 1));

        // Only a replay ack, which reads the row without advancing it.
        at(20 * DAY_MS);
        await shard.fetch(push("replaying", 1));

        at(40 * DAY_MS);
        await shard.fetch(push("other", 1));

        expect(storedWatermark("replaying")).toBe(1);
        expect(shard.runs).toBe(2);
    });

    it("adopts a returning client's next sequence after its row was swept", async () => {
        expect.assertions(4);

        await sweepAfterThreePushes();

        const response = await shard.fetch(push("returning", 4, 3));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ lastMutationId: 4, result: { runs: 5 } });
        expect(storedWatermark("returning")).toBe(4);
    });

    it("still halts a swept client that does not say which watermark it was confirmed", async () => {
        expect.assertions(4);

        await sweepAfterThreePushes();

        const response = await shard.fetch(push("returning", 4));

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "OUT_OF_ORDER", expectedMutationId: 1 } });
        expect(shard.runs).toBe(4);
    });

    it("still halts a push that skipped past the watermark its client was confirmed", async () => {
        expect.assertions(3);

        at(0);

        // No row; the client was confirmed 1 but sends 3, so 2 is missing.
        const response = await shard.fetch(push("pipelining", 3, 1));

        expect(response.status).toBe(409);
        expect(shard.runs).toBe(0);
        expect(storedWatermark("pipelining")).toBeUndefined();
    });

    it("ignores a claimed watermark below the one the shard holds", async () => {
        expect.assertions(3);

        at(0);

        for (let seq = 1; seq <= 3; seq += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential by design: each push must land before the next is classified
            await shard.fetch(push("c1", seq, seq - 1));
        }

        // Another tab with the same client id is ahead; this one was confirmed 1.
        const response = await shard.fetch(push("c1", 2, 1));

        await expect(response.json()).resolves.toEqual({ lastMutationId: 3, result: null });
        expect(shard.runs).toBe(3);
        expect(storedWatermark("c1")).toBe(3);
    });

    it("adopts a claimed watermark above a row another tab recreated", async () => {
        expect.assertions(4);

        await sweepAfterThreePushes();

        // A second tab sharing the client id reloads and starts the row again at 1.
        await shard.fetch(push("returning", 1, 0));

        const response = await shard.fetch(push("returning", 4, 3));

        expect(response.status).toBe(200);
        expect(shard.runs).toBe(6);
        expect(storedWatermark("returning")).toBe(4);
    });

    it("starts a new session of a swept client again at 1", async () => {
        expect.assertions(3);

        await sweepAfterThreePushes();

        // A reload: the new session has seen no confirmation yet.
        const response = await shard.fetch(push("returning", 1, 0));

        await expect(response.json()).resolves.toEqual({ lastMutationId: 1, result: { runs: 5 } });
        expect(storedWatermark("returning")).toBe(1);
    });
});
