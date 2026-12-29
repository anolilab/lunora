import { LunoraError } from "@lunora/errors";
import { readFunctionMetricsTotals, readRequestLog, REQUEST_LOG_TABLE } from "@lunora/observability";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeIdentityHeader } from "../../../shared/identity-header";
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
 * batch every `min(metricsFlushEvery(), 64)` dispatches (64 by default) or one second
 * after the first one, before any error row, and before every read of
 * `__lunora_reqlog__`. A development environment
 * writes through. This suite pins the order, the flush points, and that a batch
 * of successes, like a single success, never marks the table changed: only an
 * error (or a container crash) does, after its write.
 */
class BufferShard extends ShardDO {
    /** Every `recordChangedTable` call, in order, with the reqlog row count the moment it fired. */
    public readonly marks: { rows: number; table: string }[] = [];

    /** Subscription-refresh passes: the post-response drain runs `dispatchReactors` once per pass. */
    public refreshPasses = 0;

    /** The args and identity objects the last handler saw, kept so a test can mutate them after the dispatch. */
    public retained: { args?: Record<string, unknown>; identity?: Record<string, unknown> } = {};

    /** Called at each refresh pass with the reqlog row count at that moment. */
    private onRefresh: ((rows: number) => void) | undefined;

    public constructor(
        state: ShardDOState,
        env: Record<string, unknown>,
        private readonly database: ReturnType<typeof createSqliteExec>,
    ) {
        super(state, env);
    }

    public override async handleRpc(functionPath: string, args: Record<string, unknown> = {}): Promise<unknown> {
        if (functionPath.startsWith("boom:")) {
            throw new Error("boom");
        }

        this.retained = { args, identity: this.getCurrentIdentity() };

        return { ok: true };
    }

    /** Resolves at the next refresh pass with the reqlog row count then: the milestone a test awaits. */
    public async nextRefresh(): Promise<number> {
        return new Promise((resolve) => {
            this.onRefresh = resolve;
        });
    }

    // Widened so this suite reads `__lunora_reqlog__` directly through the same flush every reader takes.
    public override flushRequestLog(): void {
        super.flushRequestLog();
    }

    protected override async dispatchReactors(changed: Set<string>, runs: Map<string, number>): Promise<void> {
        this.refreshPasses += 1;
        this.onRefresh?.(rowCount(this.database));

        return super.dispatchReactors(changed, runs);
    }

    protected override recordChangedTable(table: string): void {
        this.marks.push({ rows: rowCount(this.database), table });
        super.recordChangedTable(table);
    }
}

/** Dispatches counted in the durable metric tables; 0 while nothing has created them. */
const metricRequests = (database: ReturnType<typeof createSqliteExec>): number => {
    try {
        return readFunctionMetricsTotals(database.sql).requests;
    } catch {
        return 0;
    }
};

const ADMIN_TOKEN = "s3cret-admin";

/** A configured interval, so a test reaches the count flush after eight dispatches. */
const FLUSH_EVERY_EIGHT = { LUNORA_METRICS_FLUSH_EVERY: "8" };

interface Probe {
    /** Fail the Nth attempted INSERT (1-based) with an ordinary error, which the host does not ask to retry. */
    failInsert?: (attempt: number) => boolean;
    /** INSERTs into `__lunora_reqlog__` attempted so far, refused ones included. */
    inserts: number;
    /** Refuse every statement, as the Node host does while another task holds the transaction. */
    refuseAll?: boolean;
    /** Refuse the Nth attempted INSERT (1-based) as the Node host does while another task holds the transaction. */
    refuseInsert?: (attempt: number) => boolean;
    /** INSERT and DELETE statements issued against `__lunora_reqlog__`. */
    reqlogWrites: number;
    sqlFails: boolean;
    /** DELETE (trim) statements that ran against `__lunora_reqlog__`. */
    trims: number;
}

const stateFor = (database: ReturnType<typeof createSqliteExec>, probe: Probe): ShardDOState => {
    const sql = {
        get databaseSize() {
            return 0;
        },
        exec(query: string, ...params: unknown[]) {
            if (probe.refuseAll === true) {
                throw new LunoraError("SHARD_UNAVAILABLE", "shard busy: cannot run SQL while another task holds this shard's transaction");
            }

            const statement = query.trimStart();

            if (query.includes(REQUEST_LOG_TABLE) && (statement.startsWith("INSERT") || statement.startsWith("DELETE"))) {
                // eslint-disable-next-line no-param-reassign -- the probe is the harness's own counter
                probe.reqlogWrites += 1;

                if (statement.startsWith("INSERT")) {
                    // eslint-disable-next-line no-param-reassign -- the probe is the harness's own counter
                    probe.inserts += 1;

                    if (probe.refuseInsert?.(probe.inserts) === true) {
                        throw new LunoraError("SHARD_UNAVAILABLE", "shard busy: cannot run SQL while another task holds this shard's transaction");
                    }

                    if (probe.sqlFails || probe.failInsert?.(probe.inserts) === true) {
                        throw new Error("disk full");
                    }
                } else {
                    // eslint-disable-next-line no-param-reassign -- the probe is the harness's own counter
                    probe.trims += 1;
                }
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

const rpc = (functionPath: string, args: Record<string, unknown> = {}, headers: Record<string, string> = {}): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args, functionPath }),
        headers: { "content-type": "application/json", ...headers },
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
    run: (shard: BufferShard, database: ReturnType<typeof createSqliteExec>, faults: Probe) => Promise<void>,
): Promise<void> => {
    const database = createSqliteExec();
    const faults: Probe = { inserts: 0, reqlogWrites: 0, sqlFails: false, trims: 0 };

    try {
        const shard = new BufferShard(stateFor(database, faults), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, ...env }, database);

        await run(shard, database, faults);
    } finally {
        database.close();
    }
};

/**
 * Record each merge of the request-log table into the subscription refresh state,
 * with the row count at that moment. The merge is synchronous, so an absent entry
 * proves no refresh was scheduled, which a pass counter alone could not.
 */
const trackRefreshMerges = (shard: BufferShard, database: ReturnType<typeof createSqliteExec>): number[] => {
    const merges: number[] = [];
    const target = shard as unknown as { mergeSubscriptionRefresh: (changed: Set<string>, ...rest: unknown[]) => void };
    const original = target.mergeSubscriptionRefresh.bind(shard);

    target.mergeSubscriptionRefresh = (changed, ...rest) => {
        if (changed.has(REQUEST_LOG_TABLE)) {
            merges.push(rowCount(database));
        }

        original(changed, ...rest);
    };

    return merges;
};

const paths = (database: ReturnType<typeof createSqliteExec>): string[] =>
    readRequestLog(database.sql, { limit: 10_000 })
        .toSorted((a, b) => a.seq - b.seq)
        .map((row) => row.functionPath);

/** Dispatch `q:0` to `q:<count - 1>`, one after the other. */
const dispatchMany = async (shard: { fetch: (request: Request) => Promise<Response> }, count: number): Promise<void> => {
    for (let index = 0; index < count; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- dispatches must land in order; the order is what is asserted
        await shard.fetch(rpc(`q:${String(index)}`));
    }
};

describe("shardDO request-log batching", () => {
    // Fake timers throughout, so the one-second flush timer never fires on its own mid-test.
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("writes a full batch of 64 successes with one INSERT, in dispatch order", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database, probe) => {
            await dispatchMany(shard, 63);

            expect(rowCount(database)).toBe(0);

            await shard.fetch(rpc("q:63"));

            expect(paths(database)).toStrictEqual(Array.from({ length: 64 }, (_, index) => `q:${String(index)}`));
            expect(probe.inserts).toBe(1);
        });
    });

    it("writes the batch on the configured dispatch when LUNORA_METRICS_FLUSH_EVERY is lower than 64", async () => {
        expect.assertions(2);

        await withShard(FLUSH_EVERY_EIGHT, async (shard, database) => {
            await dispatchMany(shard, 7);

            expect(rowCount(database)).toBe(0);

            await shard.fetch(rpc("q:7"));

            expect(paths(database)).toStrictEqual(["q:0", "q:1", "q:2", "q:3", "q:4", "q:5", "q:6", "q:7"]);
        });
    });

    it("writes buffered successes and the coalesced metric delta when a host flushes before close", async () => {
        expect.assertions(4);

        await withShard({}, async (shard, database) => {
            await dispatchMany(shard, 3);

            expect(rowCount(database)).toBe(0);
            expect(metricRequests(database)).toBe(0);

            shard.flushBeforeClose();

            expect(paths(database)).toStrictEqual(["q:0", "q:1", "q:2"]);
            expect(metricRequests(database)).toBe(3);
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
            vi.setSystemTime(1_000_000);
            await shard.fetch(rpc("q:early"));
            vi.setSystemTime(1_005_000);
            await shard.fetch(rpc("boom:late"));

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
            await dispatchMany(shard, 8);

            shard.flushRequestLog();

            expect(rowCount(database)).toBe(0);
        });
    });

    it("drops a batch whose write throws without failing the dispatch or retrying it", async () => {
        expect.assertions(3);

        await withShard(FLUSH_EVERY_EIGHT, async (shard, database, faults) => {
            // eslint-disable-next-line no-param-reassign -- the fault switch is the harness's own handle, flipped by the test on purpose
            faults.sqlFails = true;

            await dispatchMany(shard, 7);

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

        await withShard(FLUSH_EVERY_EIGHT, async (shard) => {
            await dispatchMany(shard, 8);

            expect(shard.marks).toStrictEqual([]);
            expect(shard.refreshPasses).toBe(0);

            await shard.fetch(rpc("boom:after"));

            // Marked once, with the error row already written, as on the unbuffered path.
            expect(shard.marks.filter((mark) => mark.table === REQUEST_LOG_TABLE)).toStrictEqual([{ rows: 9, table: REQUEST_LOG_TABLE }]);
            expect(shard.refreshPasses).toBe(1);
        });
    });

    it("writes a lone success when its one-second timer fires", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database) => {
            await shard.fetch(rpc("q:lonely"));

            expect(rowCount(database)).toBe(0);

            vi.advanceTimersByTime(999);

            expect(rowCount(database)).toBe(0);

            vi.advanceTimersByTime(1);

            expect(paths(database)).toStrictEqual(["q:lonely"]);
        });
    });

    it("writes the metric counters of a finished burst with the log batch, so a shard that goes quiet keeps them", async () => {
        expect.assertions(2);

        await withShard({}, async (shard, database) => {
            await dispatchMany(shard, 20);

            expect(metricRequests(database)).toBe(0);

            vi.advanceTimersByTime(1000);

            expect(metricRequests(database)).toBe(20);
        });
    });

    it("leaves fewer than eight counters, and any configured interval, to the next metric write", async () => {
        expect.assertions(4);

        await withShard({}, async (shard, database) => {
            await dispatchMany(shard, 7);
            vi.advanceTimersByTime(1000);

            expect(rowCount(database)).toBe(7);
            expect(metricRequests(database)).toBe(0);
        });

        await withShard({ LUNORA_METRICS_FLUSH_EVERY: "50" }, async (shard, database) => {
            await dispatchMany(shard, 20);
            vi.advanceTimersByTime(1000);

            expect(rowCount(database)).toBe(20);
            expect(metricRequests(database)).toBe(0);
        });
    });

    it("holds the metric counters back while the host refuses the log batch, then writes both", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database, probe) => {
            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseAll = true;

            await dispatchMany(shard, 20);
            vi.advanceTimersByTime(1000);

            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseAll = false;

            expect(metricRequests(database)).toBe(0);

            vi.advanceTimersByTime(1000);

            expect(rowCount(database)).toBe(20);
            expect(metricRequests(database)).toBe(20);
        });
    });

    it("writes the counters of a finished burst when successes are sampled out of the log", async () => {
        expect.assertions(4);

        await withShard({ LUNORA_REQUEST_LOG_SAMPLE: "0" }, async (shard, database) => {
            await dispatchMany(shard, 7);

            expect(vi.getTimerCount()).toBe(0);

            await dispatchMany(shard, 13);
            // A read of the empty log must not take the counters' timer with it.
            shard.flushRequestLog();
            vi.advanceTimersByTime(1000);

            expect(metricRequests(database)).toBe(20);
            expect(rowCount(database)).toBe(0);
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    it("keeps the counters of a sampled-out burst while the host refuses SQL, then writes them once", async () => {
        expect.assertions(3);

        await withShard({ LUNORA_REQUEST_LOG_SAMPLE: "0" }, async (shard, database, probe) => {
            await dispatchMany(shard, 20);

            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseAll = true;
            vi.advanceTimersByTime(1000);

            expect(vi.getTimerCount()).toBe(1);

            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseAll = false;

            expect(metricRequests(database)).toBe(0);

            vi.advanceTimersByTime(1000);

            expect(metricRequests(database)).toBe(20);
        });
    });

    it("cancels the timer on a count flush, so it writes neither again nor an empty batch", async () => {
        expect.assertions(3);

        await withShard(FLUSH_EVERY_EIGHT, async (shard, database, probe) => {
            await dispatchMany(shard, 8);

            const writes = probe.reqlogWrites;

            expect(vi.getTimerCount()).toBe(0);

            vi.advanceTimersByTime(5000);

            expect(probe.reqlogWrites).toBe(writes);
            expect(rowCount(database)).toBe(8);
        });
    });

    it("cancels the timer on an error flush", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database, probe) => {
            await shard.fetch(rpc("q:a"));
            await shard.fetch(rpc("boom:b"));

            const writes = probe.reqlogWrites;

            expect(vi.getTimerCount()).toBe(0);

            vi.advanceTimersByTime(5000);

            expect(probe.reqlogWrites).toBe(writes);
            expect(paths(database)).toStrictEqual(["q:a", "boom:b"]);
        });
    });

    it("arms one timer per burst, never two at once", async () => {
        expect.assertions(6);

        await withShard({}, async (shard, database) => {
            await shard.fetch(rpc("q:a"));
            await shard.fetch(rpc("q:b"));

            expect(vi.getTimerCount()).toBe(1);

            vi.advanceTimersByTime(1000);

            expect(vi.getTimerCount()).toBe(0);
            expect(paths(database)).toStrictEqual(["q:a", "q:b"]);

            await shard.fetch(rpc("q:c"));

            expect(vi.getTimerCount()).toBe(1);

            vi.advanceTimersByTime(1000);

            expect(vi.getTimerCount()).toBe(0);
            expect(paths(database)).toStrictEqual(["q:a", "q:b", "q:c"]);
        });
    });

    it("arms no timer in a development environment", async () => {
        expect.assertions(1);

        await withShard({ ENVIRONMENT: "development" }, async (shard) => {
            await shard.fetch(rpc("q:one"));

            expect(vi.getTimerCount()).toBe(0);
        });
    });

    it("caps a batch at 64 rows however large LUNORA_METRICS_FLUSH_EVERY is", async () => {
        expect.assertions(2);

        await withShard({ LUNORA_METRICS_FLUSH_EVERY: "1000" }, async (shard, database) => {
            await dispatchMany(shard, 63);

            expect(rowCount(database)).toBe(0);

            await shard.fetch(rpc("q:63"));

            expect(rowCount(database)).toBe(64);
        });
    });

    it("stores the args and identity as they were at dispatch, not as a handler later mutates them", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database) => {
            await shard.fetch(rpc("q:keep", { filter: { plan: "free" } }, { "x-lunora-identity": encodeIdentityHeader({ plan: "free" }) }));

            const { args, identity } = shard.retained;

            expect(identity).toStrictEqual({ plan: "free" });

            (args!["filter"] as { plan: string }).plan = "enterprise";
            identity!["plan"] = "enterprise";

            shard.flushRequestLog();

            const [row] = readRequestLog(database.sql);

            expect(row?.redactedArgs).toStrictEqual({ filter: { plan: "free" } });
            expect(row?.identity).toStrictEqual({ plan: "free" });
        });
    });

    it("keeps a batch the host refused before any row landed and writes it, in order and once, when the timer retries", async () => {
        expect.assertions(4);

        await withShard(FLUSH_EVERY_EIGHT, async (shard, database, probe) => {
            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseInsert = (attempt) => attempt === 1;

            await dispatchMany(shard, 8);

            expect(rowCount(database)).toBe(0);
            expect(probe.trims).toBe(0);

            vi.advanceTimersByTime(1000);

            expect(paths(database)).toStrictEqual(["q:0", "q:1", "q:2", "q:3", "q:4", "q:5", "q:6", "q:7"]);
            expect(probe.trims).toBe(1);
        });
    });

    it("keeps exactly the rows after a refusal part-way through a row-by-row write, so the retry duplicates none", async () => {
        expect.assertions(2);

        await withShard(FLUSH_EVERY_EIGHT, async (shard, database, probe) => {
            // The batch statement fails, so the rows go in one by one: attempts 2 and 3 land, 4 is refused.
            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.failInsert = (attempt) => attempt === 1;
            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseInsert = (attempt) => attempt === 4;

            await dispatchMany(shard, 8);

            expect(paths(database)).toStrictEqual(["q:0", "q:1"]);

            vi.advanceTimersByTime(1000);

            expect(paths(database)).toStrictEqual(["q:0", "q:1", "q:2", "q:3", "q:4", "q:5", "q:6", "q:7"]);
        });
    });

    it("bounds the buffer at 64 under a persistent refusal, dropping the oldest successes and never the older error", async () => {
        expect.assertions(3);

        await withShard({}, async (shard, database, probe) => {
            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseInsert = () => true;

            // The error is the OLDEST row, so an oldest-first cap that ignored outcome would drop it.
            await shard.fetch(rpc("boom:kept"));

            await dispatchMany(shard, 70);

            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseInsert = undefined;
            shard.flushRequestLog();

            const written = paths(database);

            expect(written).toHaveLength(64);
            expect(written[0]).toBe("boom:kept");
            expect(written[1]).toBe("q:7");
        });
    });

    it("refreshes live views once, after the row exists, when a retry lands an error row the host refused", async () => {
        expect.assertions(4);

        await withShard({}, async (shard, database, probe) => {
            const merges = trackRefreshMerges(shard, database);

            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseInsert = (attempt) => attempt === 1;

            await shard.fetch(rpc("boom:deferred"));

            // Refused and put back: no mark, so no wasted refresh over a row that is not there.
            expect(shard.marks).toStrictEqual([]);

            const refreshed = shard.nextRefresh();

            await vi.advanceTimersByTimeAsync(1000);

            await expect(refreshed).resolves.toBe(1);
            expect(merges).toStrictEqual([1]);
            expect(shard.refreshPasses).toBe(1);
        });
    });

    it("refreshes nothing when a retry lands only successes", async () => {
        expect.assertions(2);

        await withShard(FLUSH_EVERY_EIGHT, async (shard, database, probe) => {
            const merges = trackRefreshMerges(shard, database);

            // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
            probe.refuseInsert = (attempt) => attempt === 1;

            await dispatchMany(shard, 8);

            vi.advanceTimersByTime(1000);

            expect(rowCount(database)).toBe(8);
            expect(merges).toStrictEqual([]);
        });
    });

    it("unrefs the pending flush timer while only successes wait, and keeps it referenced for a refused error row", async () => {
        expect.assertions(4);

        // Real timers: the fake ones have no ref count to inspect.
        vi.useRealTimers();

        const handles: { hasRef: () => boolean }[] = [];
        const realSetTimeout = globalThis.setTimeout;
        const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((...args: Parameters<typeof setTimeout>) => {
            const handle = realSetTimeout(...args);

            handles.push(handle);

            return handle;
        }) as typeof setTimeout);

        try {
            await withShard({}, async (shard, _database, probe) => {
                await shard.fetch(rpc("q:pending"));

                expect(handles).toHaveLength(1);
                expect(handles[0]?.hasRef()).toBe(false);

                // The error write carries the waiting success with it; the host refuses it and both are put back.
                // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
                probe.refuseInsert = () => true;
                await shard.fetch(rpc("boom:refused"));

                expect(handles).toHaveLength(2);
                expect(handles[1]?.hasRef()).toBe(true);

                // eslint-disable-next-line no-param-reassign -- the probe is the harness's own switch
                probe.refuseInsert = undefined;
                // Written now, so the timer is cleared before the database closes.
                shard.flushRequestLog();
            });
        } finally {
            spy.mockRestore();
        }
    });
});
