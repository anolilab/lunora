import { readRequestLog, REQUEST_LOG_TABLE } from "@lunora/observability";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const rowCount = (database: ReturnType<typeof createSqliteExec>): number => {
    try {
        return readRequestLog(database.sql, { limit: 10_000 }).length;
    } catch {
        return 0;
    }
};

/**
 * Successful request-log rows are buffered in production and written as one
 * batch every `metricsFlushEvery()` dispatches (8 by default), before any error
 * row, and before every read of `__lunora_reqlog__`. A development environment
 * writes through. This suite pins the order, the flush points, and that a batch
 * of successes, like a single success, never marks the table changed: only an
 * error (or a container crash) does, after its write.
 */
class BufferShard extends ShardDO {
    /** Every `recordChangedTable` call, in order, with the reqlog row count the moment it fired. */
    public readonly marks: { rows: number; table: string }[] = [];

    /** Subscription-refresh passes: the post-response drain runs `dispatchReactors` once per pass. */
    public refreshPasses = 0;

    public constructor(
        state: ShardDOState,
        env: Record<string, unknown>,
        private readonly database: ReturnType<typeof createSqliteExec>,
    ) {
        super(state, env);
    }

    // eslint-disable-next-line class-methods-use-this -- test double: the dispatch result is fixed, no shard state is needed
    public override async handleRpc(functionPath: string): Promise<unknown> {
        if (functionPath.startsWith("boom:")) {
            throw new Error("boom");
        }

        return { ok: true };
    }

    // Widened so this suite reads `__lunora_reqlog__` directly through the same flush every reader takes.
    public override flushRequestLog(): void {
        super.flushRequestLog();
    }

    protected override async dispatchReactors(changed: Set<string>, runs: Map<string, number>): Promise<void> {
        this.refreshPasses += 1;

        return super.dispatchReactors(changed, runs);
    }

    protected override recordChangedTable(table: string): void {
        this.marks.push({ rows: rowCount(this.database), table });
        super.recordChangedTable(table);
    }
}

const ADMIN_TOKEN = "s3cret-admin";

const stateFor = (database: ReturnType<typeof createSqliteExec>, sqlFails: () => boolean): ShardDOState => {
    const sql = {
        get databaseSize() {
            return 0;
        },
        exec(query: string, ...params: unknown[]) {
            if (sqlFails() && query.includes(REQUEST_LOG_TABLE) && query.startsWith("INSERT")) {
                throw new Error("disk full");
            }

            return (database.sql as unknown as { exec: (q: string, ...p: unknown[]) => unknown }).exec(query, ...params);
        },
    };

    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql },
    };
};

const rpc = (functionPath: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

const adminRequest = (functionPath: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
        method: "POST",
    });

const withShard = async (
    env: Record<string, unknown>,
    run: (shard: BufferShard, database: ReturnType<typeof createSqliteExec>, faults: { sqlFails: boolean }) => Promise<void>,
): Promise<void> => {
    const database = createSqliteExec();
    const faults = { sqlFails: false };

    try {
        const shard = new BufferShard(
            stateFor(database, () => faults.sqlFails),
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, ...env },
            database,
        );

        await run(shard, database, faults);
    } finally {
        database.close();
    }
};

const paths = (database: ReturnType<typeof createSqliteExec>): string[] =>
    readRequestLog(database.sql, { limit: 10_000 })
        .toSorted((a, b) => a.seq - b.seq)
        .map((row) => row.functionPath);

describe("shardDO request-log batching", () => {
    it("writes no row for the first seven successes and all eight, in dispatch order, on the eighth", async () => {
        expect.assertions(2);

        await withShard({}, async (shard, database) => {
            for (let index = 0; index < 7; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- dispatches must land in order; the order is what is asserted
                await shard.fetch(rpc(`q:${String(index)}`));
            }

            expect(rowCount(database)).toBe(0);

            await shard.fetch(rpc("q:7"));

            expect(paths(database)).toStrictEqual(["q:0", "q:1", "q:2", "q:3", "q:4", "q:5", "q:6", "q:7"]);
        });
    });

    it("writes an error at once, after the buffered successes before it", async () => {
        expect.assertions(2);

        await withShard({}, async (shard, database) => {
            await shard.fetch(rpc("q:a"));
            await shard.fetch(rpc("q:b"));
            await shard.fetch(rpc("boom:c"));

            const rows = readRequestLog(database.sql).toSorted((a, b) => a.seq - b.seq);

            expect(rows.map((row) => row.functionPath)).toStrictEqual(["q:a", "q:b", "boom:c"]);
            expect(rows.map((row) => row.outcome)).toStrictEqual(["ok", "ok", "error"]);
        });
    });

    it("keeps each row's dispatch-time timestamp rather than the flush time", async () => {
        expect.assertions(1);

        await withShard({}, async (shard, database) => {
            vi.useFakeTimers({ toFake: ["Date"] });

            try {
                vi.setSystemTime(1_000_000);
                await shard.fetch(rpc("q:early"));
                vi.setSystemTime(1_005_000);
                await shard.fetch(rpc("boom:late"));
            } finally {
                vi.useRealTimers();
            }

            const rows = readRequestLog(database.sql).toSorted((a, b) => a.seq - b.seq);

            expect(rows.map((row) => row.ts)).toStrictEqual([1_000_000, 1_005_000]);
        });
    });

    it("serves buffered successes to a getRequestLog read", async () => {
        expect.assertions(2);

        await withShard({}, async (shard, database) => {
            await shard.fetch(rpc("q:a"));
            await shard.fetch(rpc("q:b"));

            expect(rowCount(database)).toBe(0);

            const response = await shard.fetch(adminRequest(ADMIN_FUNCTIONS.getRequestLog));
            const body = await response.json<{ result: { entries: { functionPath: string }[] } }>();

            expect(body.result.entries.map((entry) => entry.functionPath)).toStrictEqual(["q:b", "q:a"]);
        });
    });

    it("still samples successes out before they reach the buffer", async () => {
        expect.assertions(1);

        await withShard({ LUNORA_REQUEST_LOG_SAMPLE: "0" }, async (shard, database) => {
            for (let index = 0; index < 8; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- dispatches must land in order; the order is what is asserted
                await shard.fetch(rpc(`q:${String(index)}`));
            }

            shard.flushRequestLog();

            expect(rowCount(database)).toBe(0);
        });
    });

    it("drops a batch whose write throws without failing the dispatch or retrying it", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database, faults) => {
            // eslint-disable-next-line no-param-reassign -- the fault switch is the harness's own handle, flipped by the test on purpose
            faults.sqlFails = true;

            for (let index = 0; index < 7; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- dispatches must land in order; the order is what is asserted
                await shard.fetch(rpc(`q:${String(index)}`));
            }

            const response = await shard.fetch(rpc("q:7"));

            expect(response.status).toBe(200);

            // eslint-disable-next-line no-param-reassign -- the fault switch is the harness's own handle, flipped by the test on purpose
            faults.sqlFails = false;
            await shard.fetch(rpc("boom:after"));

            // The failed batch is gone, not carried into the next write.
            expect(paths(database)).toStrictEqual(["boom:after"]);
            expect(rowCount(database)).toBe(1);
        });
    });

    it("writes one success through at once in a development environment", async () => {
        expect.assertions(1);

        await withShard({ ENVIRONMENT: "development" }, async (shard, database) => {
            await shard.fetch(rpc("q:one"));

            expect(paths(database)).toStrictEqual(["q:one"]);
        });
    });

    it("lets a batch of eight read-only successes trigger no refresh pass, while an error marks the table after its write", async () => {
        expect.assertions(4);

        await withShard({}, async (shard) => {
            for (let index = 0; index < 8; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- dispatches must land in order; the order is what is asserted
                await shard.fetch(rpc(`q:${String(index)}`));
            }

            expect(shard.marks).toStrictEqual([]);
            expect(shard.refreshPasses).toBe(0);

            await shard.fetch(rpc("boom:after"));

            // Marked once, with the error row already written, as on the unbuffered path.
            expect(shard.marks.filter((mark) => mark.table === REQUEST_LOG_TABLE)).toStrictEqual([{ rows: 9, table: REQUEST_LOG_TABLE }]);
            expect(shard.refreshPasses).toBe(1);
        });
    });
});
