import { readRequestLog } from "@lunora/observability";
import type { SchemaLike, SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { LogEvent } from "../../../shared/log-event";
import type { MetricEvent } from "../../../shared/metric-event";
import type { SpanEvent } from "../../../shared/span-event";
import type { QueryReadScope, ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The durable request log's `tablesRead` / `cacheHit` are produced deep inside
 * the cached-query path and consumed at the end of the dispatch — on both sides
 * of the handler's awaits. A Durable Object serves concurrent `/rpc` dispatches,
 * so holding them on instance fields filed one request's read set and cache-hit
 * flag under ANOTHER request's row. They are threaded per dispatch instead; this
 * suite pins that.
 */

/**
 * A shard whose handlers stamp a read through the real ctx-db read hook, park on
 * a per-path gate, and expose one seam (`parkOnFlush`) that runs after a
 * dispatch has recorded its request-log entry but before its `finally` clears the
 * per-request state — the window a concurrent dispatch resumes in.
 */
class AttributionShard extends ShardDO {
    /** functionPath -> the gate its handler parks on, resolved by the test. */
    public gates = new Map<string, Promise<void>>();

    /** functionPath -> resolver fired as its handler enters, so the test can sequence the interleave. */
    public entered = new Map<string, () => void>();

    /** Ran once, from inside the post-response subscription drain of whichever dispatch flushes first. */
    public parkOnFlush: (() => Promise<void>) | undefined;

    public override async handleRpc(functionPath: string, _args?: Record<string, unknown>, _headroom?: unknown, scope?: QueryReadScope): Promise<unknown> {
        const table = functionPath.split(":")[0] ?? "";

        // Real wiring: this is the hook a generated subclass hands to
        // `createShardCtxDb` as `onRead`, bound to THIS dispatch's read scope so
        // the dep lands in its own tracker.
        this.getCtxDbReadHook(scope)(table, `${table}-1`);
        // Gives the tail of the dispatch a non-empty change set, so
        // `flushChangedTables` actually runs the drain that `dispatchReactors`
        // (and with it `parkOnFlush`) sits in.
        this.recordChangedTable(table);
        this.entered.get(functionPath)?.();

        await this.gates.get(functionPath);

        return { ok: true };
    }

    // Widened so this suite reads `__lunora_reqlog__` directly through the same flush every reader takes.
    public override flushRequestLog(): void {
        super.flushRequestLog();
    }

    protected override isCacheableQuery(): boolean {
        return this.reactiveCache !== undefined;
    }

    protected override async dispatchReactors(changed: Set<string>, runs: Map<string, number>): Promise<void> {
        const park = this.parkOnFlush;

        this.parkOnFlush = undefined;

        await park?.();

        return super.dispatchReactors(changed, runs);
    }
}

const makeState = (database: ReturnType<typeof createSqliteExec>): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

const rpc = (functionPath: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

describe("shardDO request-log attribution", () => {
    it("files cache-hit and read tables under the dispatch that produced them, not the one that finished last", async () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            const shard = new AttributionShard(makeState(database), {}, { reactiveCache: {} });

            const gateA = Promise.withResolvers<undefined>();
            const gateB = Promise.withResolvers<undefined>();
            const enteredA = Promise.withResolvers<undefined>();
            const enteredB = Promise.withResolvers<undefined>();

            shard.gates.set("notes:list", gateA.promise);
            shard.gates.set("other:list", gateB.promise);
            shard.entered.set("notes:list", () => {
                enteredA.resolve(undefined);
            });
            shard.entered.set("other:list", () => {
                enteredB.resolve(undefined);
            });

            // B arrives while A is parked on an await. Each mints its own read
            // scope, so both are memoized and each reports only its own tables.
            const a = shard.fetch(rpc("notes:list"));

            await enteredA.promise;

            const b = shard.fetch(rpc("other:list"));

            await enteredB.promise;

            // Resume B only once A has resolved its cached query AND recorded its
            // own request-log entry — the window where the shared fields still held
            // A's numbers and B was about to read them as its own.
            shard.parkOnFlush = async () => {
                gateB.resolve(undefined);

                await b;
            };
            gateA.resolve(undefined);

            await a;
            shard.flushRequestLog();

            const rows = readRequestLog(database.sql);
            const byPath = new Map(rows.map((row) => [row.functionPath, row]));

            expect(byPath.get("notes:list")?.tablesRead).toContain("notes");
            // B ran concurrently under its OWN scope: it reports its own table,
            // never A's, and files its own cache-hit verdict.
            expect(byPath.get("other:list")?.tablesRead).toStrictEqual(["other"]);
            expect(byPath.get("other:list")?.cacheHit).toBe(false);
        } finally {
            database.close();
        }
    });
});

const ADMIN_TOKEN = "attribution-admin";

const taskSchema = { tables: { tasks: { indexes: [], shape: { assignee: { kind: "string" } } } } } as unknown as SchemaLike;

/** A shard whose cached queries read through a real `ctx.db`, wired as a generated one wires it. */
class ReadingShard extends AttributionShard {
    public rows: SqlExec | undefined;

    public override async handleRpc(functionPath: string, _args?: Record<string, unknown>, _headroom?: unknown, scope?: QueryReadScope): Promise<unknown> {
        const database = createShardContextDatabase({
            onRead: this.getCtxDbReadHook(scope),
            onReadRange: this.getCtxDbReadRangeHook(scope),
            schema: taskSchema,
            sql: this.rows!,
        });

        return functionPath === "tasks:count" ? database.count("tasks", { assignee: "ada" }) : database.findMany("tasks", { where: { assignee: "ada" } });
    }
}

describe("shardDO attribution of a read reported by value", () => {
    it("logs the table it read, and counts only a reduction as a scan", async () => {
        expect.assertions(2);

        const database = createSqliteExec();

        try {
            runShardMigrations(database.sql, taskSchema);

            const shard = new ReadingShard(makeState(database), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN }, { reactiveCache: {} });

            shard.rows = database.sql;
            await shard.fetch(rpc("tasks:mine"));
            await shard.fetch(rpc("tasks:count"));
            shard.flushRequestLog();

            expect(readRequestLog(database.sql).map(({ functionPath, tablesRead }) => [functionPath, tablesRead])).toStrictEqual(
                expect.arrayContaining([
                    ["tasks:mine", ["tasks"]],
                    ["tasks:count", ["tasks"]],
                ]),
            );

            const stats = await shard.fetch(
                new Request("https://shard.internal/rpc", {
                    body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:getFunctionStats" }),
                    headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                    method: "POST",
                }),
            );
            const { result } = await stats.json<{ result: { functions: { path: string; scans: number }[] } }>();

            expect(Object.fromEntries(result.functions.map(({ path, scans }) => [path, scans]))).toStrictEqual({ "tasks:count": 1, "tasks:mine": 0 });
        } finally {
            database.close();
        }
    });
});

const TRACE_A = "0af7651916cd43dd8448eb211c80319c";
const TRACE_B = "1bb7652917de54ee9559fc322d91420d";

/** A shard whose handler builds its telemetry first and uses it only after its gate opens, as an action awaiting a fetch does. */
class TelemetryShard extends AttributionShard {
    public readonly logged: LogEvent[] = [];

    public readonly measured: MetricEvent[] = [];

    public readonly exportedSpans: SpanEvent[] = [];

    private readonly sink = {
        onLog: (event: LogEvent) => {
            this.logged.push(event);
        },
        onMetric: (event: MetricEvent) => {
            this.measured.push(event);
        },
        onSpan: (span: SpanEvent) => {
            this.exportedSpans.push(span);
        },
    };

    public override async handleRpc(functionPath: string): Promise<unknown> {
        const log = this.makeLogger(functionPath, this.sink);
        const metrics = this.makeMetrics(functionPath, this.sink);
        const anchor = this.resolveDispatchAnchor();
        const trace = this.makeTracer(functionPath, this.sink, anchor);

        this.makeDispatchSpan(anchor, this.sink).setAttribute("probe", true);
        this.recordChangedTable("notes");
        this.entered.get(functionPath)?.();

        await this.gates.get(functionPath);

        log.error("late");
        log.with({ part: 1 }).event("late.event");
        metrics.count("late");
        await trace("late", () => undefined);

        return { ok: true };
    }

    /** One traced `ctx.db` read and one log line of a live-query re-run for the socket of `userId`. */
    public async rerun(userId: string): Promise<void> {
        const anchor = this.resolveDispatchAnchor({ userId });

        this.makeLogger("notes:list", this.sink, anchor).info("rerun");
        await this.instrumentDb({ get: async () => undefined }, "notes:list", anchor, { ...this.sink, instrumentDatabase: "spans" }).get();
    }
}

const callerRpc = (functionPath: string, userId: string, traceId: string): Request => {
    const request = rpc(functionPath);

    request.headers.set("x-lunora-userid", userId);
    request.headers.set("traceparent", `00-${traceId}-b7ad6b7169203331-01`);

    return request;
};

describe("shardDO ctx telemetry attribution", () => {
    it("files late log lines, spans and measurements under their own call after another call ran", async () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            const shard = new TelemetryShard(makeState(database), {});
            const parked = Promise.withResolvers<undefined>();
            const entered = Promise.withResolvers<undefined>();

            shard.gates.set("a:run", parked.promise);
            shard.entered.set("a:run", () => {
                entered.resolve(undefined);
            });

            const a = shard.fetch(callerRpc("a:run", "alice", TRACE_A));

            await entered.promise;
            await shard.fetch(callerRpc("b:run", "bob", TRACE_B));

            parked.resolve(undefined);
            await a;

            const own = { functionPath: "a:run", traceId: TRACE_A, userId: "alice" };

            expect(shard.logged.filter((event) => event.functionPath === "a:run" && event.message !== "lunora.dispatch")).toMatchObject([own, own]);
            expect(shard.exportedSpans.filter((span) => span.functionPath === "a:run")).toMatchObject([own]);
            expect(shard.measured.filter((event) => event.functionPath === "a:run")).toMatchObject([{ traceId: TRACE_A }]);
        } finally {
            database.close();
        }
    });

    it("names the call's own user on its wide event when another call runs during its write flush", async () => {
        expect.assertions(1);

        const database = createSqliteExec();

        try {
            const shard = new TelemetryShard(makeState(database), {});

            shard.parkOnFlush = async () => {
                await shard.fetch(callerRpc("b:run", "bob", TRACE_B));
            };

            await shard.fetch(callerRpc("a:run", "alice", TRACE_A));

            expect(shard.logged.filter((event) => event.functionPath === "a:run" && event.message === "lunora.dispatch")).toMatchObject([
                { traceId: TRACE_A, userId: "alice" },
            ]);
        } finally {
            database.close();
        }
    });

    it("files a live-query re-run under the subscriber and one trace of its own, not the writer's", async () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            const shard = new TelemetryShard(makeState(database), {});

            shard.parkOnFlush = () => shard.rerun("subscriber");

            await shard.fetch(callerRpc("a:run", "alice", TRACE_A));

            const line = shard.logged.find((event) => event.functionPath === "notes:list");
            const read = shard.exportedSpans.find((span) => span.functionPath === "notes:list");

            expect([line?.userId, read?.userId]).toStrictEqual(["subscriber", "subscriber"]);
            expect(line?.traceId).toBe(read?.traceId);
            expect(line?.traceId).not.toBe(TRACE_A);
        } finally {
            database.close();
        }
    });
});
