/**
 * Test entry-point Worker for the `@cloudflare/vitest-plugin` Miniflare
 * runtime.
 *
 * The pool boots this worker inside a real `workerd` process. Our tests then
 * use `cloudflare:test`'s `env`, `runInDurableObject`, and `runDurableObjectAlarm`
 * helpers to drive the DOs declared below.
 *
 * The previous revision installed a `toShardState` adapter that flipped the
 * legacy `state.serializeAttachment(ws, value)` shape onto the runtime-native
 * `ws.serializeAttachment(value)` API. Now that `ShardDO` itself calls the
 * runtime API directly the adapter is gone and `DurableObjectState` is
 * passed straight through — structurally compatible with `ShardDOState`.
 */
import { LunoraError } from "@lunora/errors";
import { readRequestLog } from "@lunora/observability";
import type { DatabaseWriterLike, MutationDelta } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { DurableObject } from "cloudflare:workers";

import { AdminRevocationDO } from "../../src/admin-revocation-do";
import { mergeDurableObjects } from "../../src/merge-durable-objects";
import { SessionDO } from "../../src/session-do";
import type { ShardDOState } from "../../src/shard-do";
import { ShardDO } from "../../src/shard-do";
import { ShardRegistryDO } from "../../src/shard-registry-do";
import messagesSchema from "../_helpers/messages-schema";
import type { DeliveryAuthorizationTestDO } from "./delivery-authorization-worker";
import type TestLazyShardDO from "./lazy-gate/worker";

interface Env {
    ADMIN_REVOCATIONS: DurableObjectNamespace;
    AUTHORIZED: DurableObjectNamespace<DeliveryAuthorizationTestDO>;
    COUNTER: DurableObjectNamespace<TestCounterDO>;
    ECHO: DurableObjectNamespace<TestEchoDO>;
    /** The store behind the sync shard's `.global()` shape. */
    GLOBAL_DB: D1Database;
    LAZY_SHARD: DurableObjectNamespace<TestLazyShardDO>;
    LIVE_SHARD: DurableObjectNamespace<TestLiveShardDO>;
    LUNORA_ALLOWED_ORIGINS?: string;
    /** Bound by the pool (see `vitest.config.ts`); the live tests sign a subscribe with it, and the shards check it. */
    LUNORA_RELAY_SECRET: string;
    MERGED: DurableObjectNamespace;
    SESSION: DurableObjectNamespace<TestSessionDO>;
    SHARD: DurableObjectNamespace<TestShardDO>;
    SYNC: DurableObjectNamespace<TestSyncDO>;
}

const WHISPER_AUTHORIZER = "whisper:authorize";

class ConcreteShard extends ShardDO {
    public constructor(
        state: ShardDOState,
        env: unknown,
        private readonly outer: TestShardDO,
    ) {
        super(state, env);
    }

    public override async handleRpc(functionPath: string, args: Record<string, unknown>): Promise<unknown> {
        this.outer.lastRpcCall = { args, functionPath };

        if (functionPath === WHISPER_AUTHORIZER && this.outer.whisperVerdict !== undefined) {
            return this.outer.whisperVerdict.promise;
        }

        if (this.outer.rpcError !== undefined) {
            throw this.outer.rpcError;
        }

        return this.outer.rpcResult;
    }

    public override broadcastDelta(delta: MutationDelta): void {
        super["broadcastDelta"](delta);
    }

    /** The sockets joined to `topic`, read through the shard's own membership check. */
    public whisperMembers(sockets: WebSocket[], topic: string): number {
        return sockets.filter((ws) => this["isWhisperMember"](ws, topic)).length;
    }

    /** Whether a join of `topic` still awaits its authorizer on some socket. */
    public whisperJoinPending(sockets: WebSocket[], topic: string): boolean {
        return sockets.some((ws) => this["pendingWhisperJoins"].get(ws)?.has(topic) === true);
    }

    // Only while a test holds a verdict: every other test on this binding joins whisper topics unauthorized.
    protected override lifecycleHookPaths(event: "connect" | "disconnect" | "init" | "reactor" | "whisper"): ReadonlyArray<string> {
        return event === "whisper" && this.outer.whisperVerdict !== undefined ? [WHISPER_AUTHORIZER] : super.lifecycleHookPaths(event);
    }
}

class TestShardDO extends DurableObject<Env> {
    public rpcError: Error | undefined;

    public rpcResult: unknown = { ok: true };

    public lastRpcCall: { args: Record<string, unknown>; functionPath: string } | undefined;

    /** Set to hold every whisper join's authorizer until the test resolves it. */
    public whisperVerdict: PromiseWithResolvers<boolean> | undefined;

    private readonly shard: ConcreteShard;

    public constructor(context: DurableObjectState, env: Env) {
        super(context, env);
        this.shard = new ConcreteShard(context as unknown as ShardDOState, env, this);
    }

    public setRpcError(error: Error): void {
        this.rpcError = error;
    }

    public override fetch(request: Request): Promise<Response> {
        return this.shard.fetch(request);
    }

    public override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
        return this.shard.webSocketMessage(ws, message);
    }

    public override webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): Promise<void> {
        return this.shard.webSocketClose(ws, code, reason, wasClean);
    }

    /**
     * Deliver alarms to the shard. Without this override workerd has no alarm
     * handler to wake, so any alarm the host-contract suite (or the global-poll
     * loop) arms would surface as a runtime error instead of a dispatch.
     */
    public override alarm(): Promise<void> {
        return this.shard.alarm();
    }

    public broadcast(delta: MutationDelta): void {
        this.shard.broadcastDelta(delta);
    }

    public holdWhisperVerdict(): void {
        this.whisperVerdict = Promise.withResolvers<boolean>();
    }

    public releaseWhisperVerdict(allowed: boolean): void {
        this.whisperVerdict?.resolve(allowed);
    }

    public whisperMembers(topic: string): number {
        return this.shard.whisperMembers(this.ctx.getWebSockets(), topic);
    }

    public whisperJoinPending(topic: string): boolean {
        return this.shard.whisperJoinPending(this.ctx.getWebSockets(), topic);
    }
}

/**
 * A declared live stream, shaped like the `defineLiveStream` value the generated shard returns from `liveStreams()`: one topic,
 * `feed`, whose payload validator really parses, so a publish is checked by the same code path a generated shard runs.
 */
const feedStream = {
    retention: () => undefined,
    validatePublish: (topic: string, payload: unknown): unknown => {
        if (topic !== "feed") {
            throw new LunoraError("BAD_REQUEST", `"${topic}" is not a declared topic`, { status: 400 });
        }

        try {
            return v.object({ text: v.string() }).parse(payload);
        } catch (error) {
            // As `defineLiveStream` does: a validator's own error becomes the publish refusal.
            throw new LunoraError("BAD_REQUEST", `publish to "${topic}" was refused: ${String(error)}`, { status: 400 });
        }
    },
};

/** The same declaration with `retain`: a topic that keeps its last few messages for a late or reconnecting subscriber. */
const keptStream = {
    ...feedStream,
    retention: () => {
        return { maxAgeMs: 60 * 60_000, maxMessages: 3 };
    },
};

/**
 * A shard that declares live streams, the way the generated subclass does: `feed` is held from the start, and `late` is
 * imported on the first publish to it, as a lazy generated shard imports a stream's module (`loadLiveStream`).
 */
class ConcreteLiveShard extends ShardDO {
    private readonly loaded = new Map<string, typeof feedStream>();

    // eslint-disable-next-line class-methods-use-this -- test double: this shard serves publishes only, never an RPC
    public override async handleRpc(): Promise<unknown> {
        return null;
    }

    protected override loadLiveStream(stream: string): Promise<void> | undefined {
        if (stream !== "late" || this.loaded.has(stream)) {
            return undefined;
        }

        const load = async (): Promise<void> => {
            this.loaded.set(stream, feedStream);
        };

        return load();
    }

    protected override liveStreams() {
        return { feed: feedStream, kept: keptStream, ...Object.fromEntries(this.loaded) };
    }
}

class TestLiveShardDO extends DurableObject<Env> {
    private readonly shard: ConcreteLiveShard;

    public constructor(context: DurableObjectState, env: Env) {
        super(context, env);
        this.shard = new ConcreteLiveShard(context as unknown as ShardDOState, env);
    }

    public override fetch(request: Request): Promise<Response> {
        return this.shard.fetch(request);
    }
}

/** Paths {@link ConcreteCountingShard} reports as ACTIONS — ungated, so a parked one really is interleavable with a sibling dispatch. */
const COUNTER_ACTION_PATHS = new Set([
    "counter:hang",
    "counter:hangRelease",
    "counter:hangStats",
    "counter:park",
    "counter:release",
    "counter:reqlog",
    "counter:slow",
    "counter:slowRelease",
    "counter:slowRuns",
]);

/**
 * A shard whose handler bumps a counter INSIDE a transaction and commits the
 * mutation-replay dedup row atomically with it via `commitMutationBookkeeping`
 * — exactly the pattern generated `handleRpc` mutation branches use
 * (`packages/codegen/src/emit/shard-dispatch.ts`, the `registered.kind === "mutation"`
 * branch), and NOT the post-`handleRpc` `recordPostDispatchBookkeeping`
 * fallback that exists for actions/queries. Real generated mutations commit
 * the dedup row inside the handler's own transaction, so this is the shape
 * that has to be race-free under real `blockConcurrencyWhile` nesting.
 */
class ConcreteCountingShard extends ShardDO {
    public runs = 0;

    /**
     * How many times `counter:slow` has entered its handler. Only the FIRST run
     * parks; every later one returns at once. That asymmetry is what lets the
     * in-flight-claim test assert a run COUNT rather than time out — an unfixed
     * shard runs the second dispatch concurrently, and a second dispatch that
     * also parked would hang the test instead of failing it.
     */
    public slowRuns = 0;

    /** `counter:hang` bookkeeping: handler entries, and how many of them ran to completion. */
    public hangStats = { finished: 0, released: false, runs: 0 };

    /** What `fence:send` and `fence:close` did, in order. */
    public readonly fenceEvents: string[] = [];

    private fenceClosed = false;

    private migrated = false;

    /** Resolver for the in-flight `counter:park` dispatch, fired by `counter:release`. */
    private releasePark: (() => void) | undefined;

    /** Resolver for the parked first `counter:slow` dispatch, fired by `counter:slowRelease`. */
    private releaseSlow: (() => void) | undefined;

    public override async handleRpc(functionPath: string): Promise<unknown> {
        this.ensureMigrated();

        // `counter:park` and `counter:release` are ACTIONS (see
        // `isMutationFunction`), so neither takes the single-writer gate and a
        // parked one really is interleavable with a sibling dispatch — the
        // window `restoreRequestScope` exists for.
        if (functionPath === "counter:park") {
            await new Promise<void>((resolve) => {
                this.releasePark = resolve;
            });

            return { parked: true };
        }

        if (functionPath === "counter:release") {
            this.releasePark?.();
            this.releasePark = undefined;

            return { released: true };
        }

        // The long ACTION the scheduler's at-least-once re-delivery can land on
        // top of (#803): ungated, so nothing but the in-flight claim stops a
        // second delivery of the same `x-lunora-mutation-id` running alongside.
        if (functionPath === "counter:slow") {
            this.slowRuns += 1;

            const run = this.slowRuns;

            if (run === 1) {
                await new Promise<void>((resolve) => {
                    this.releaseSlow = resolve;
                });
            }

            return { run };
        }

        if (functionPath === "counter:slowRelease") {
            this.releaseSlow?.();
            this.releaseSlow = undefined;

            return { released: true };
        }

        // Parked on real TIMER I/O rather than a bare promise, so the wait is
        // owned by the request's I/O context the way an outbound call is.
        if (functionPath === "counter:hang") {
            this.hangStats.runs += 1;

            while (!this.hangStats.released) {
                // eslint-disable-next-line no-await-in-loop -- polling a flag is the point: each wait is request-owned timer I/O
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 10);
                });
            }

            this.hangStats.finished += 1;

            return { run: this.hangStats.runs };
        }

        if (functionPath === "counter:hangRelease") {
            this.hangStats.released = true;

            return { released: true };
        }

        if (functionPath === "counter:hangStats") {
            return { ...this.hangStats };
        }

        if (functionPath === "counter:slowRuns") {
            return { runs: this.slowRuns };
        }

        // The durable request log, as the studio and Logpush see it. Read
        // through the shard's own sql handle so the rows are the ones this DO
        // actually wrote, after the flush every reader of the table takes.
        if (functionPath === "counter:reqlog") {
            this.flushRequestLog();

            return readRequestLog(this.sql as Parameters<typeof readRequestLog>[0]);
        }

        // Checks the local fence, then awaits I/O the way a `.global()` write does, then writes locally.
        if (functionPath === "fence:send") {
            return this.runInTransaction(async () => {
                if (this.fenceClosed) {
                    this.fenceEvents.push("send:refused");

                    return { events: [...this.fenceEvents] };
                }

                this.fenceEvents.push("send:checked");

                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 10);
                });

                this.fenceEvents.push("send:written");

                return { events: [...this.fenceEvents] };
            });
        }

        if (functionPath === "fence:close") {
            return this.runInTransaction(() => {
                this.fenceClosed = true;
                this.fenceEvents.push("close");

                return { events: [...this.fenceEvents] };
            });
        }

        return this.runInTransaction(() => {
            this.runs += 1;

            const result = { runs: this.runs };

            this.commitMutationBookkeeping(result);

            return result;
        });
    }

    protected override ensureMigrated(): void {
        if (this.migrated) {
            return;
        }

        runShardMigrations(this.sql as Parameters<typeof runShardMigrations>[0], messagesSchema);
        this.migrated = true;
    }

    // eslint-disable-next-line class-methods-use-this -- pure predicate over the path, mirroring the codegen override
    protected override isMutationFunction(functionPath: string): boolean {
        return !COUNTER_ACTION_PATHS.has(functionPath);
    }
}

class TestCounterDO extends DurableObject<Env> {
    private readonly shard: ConcreteCountingShard;

    public constructor(context: DurableObjectState, env: Env) {
        super(context, env);
        this.shard = new ConcreteCountingShard(context as unknown as ShardDOState, env);
    }

    public override fetch(request: Request): Promise<Response> {
        return this.shard.fetch(request);
    }
}

/**
 * A minimal Durable Object that echoes its own id.
 *
 * The `ShardDirectory` conformance tests need a dispatch target whose response
 * body is a pure function of *which* object was resolved — that is what makes
 * "the same shard key resolves to the same shard" an observable assertion
 * rather than a coincidence of two identical 404s.
 */
class TestEchoDO extends DurableObject<Env> {
    public override async fetch(request: Request): Promise<Response> {
        return new Response(`${new URL(request.url).pathname}:${this.ctx.id.toString()}`);
    }
}

/**
 * A real, sync-engine-capable `ShardDO` for the local-first poke protocol e2e.
 *
 * Unlike {@link ConcreteShard} (an RPC echo), this subclass runs migrations and
 * writes through a real `createShardCtxDb` writer inside the live Durable
 * Object, so the full pipeline executes against workerd's SQLite + the
 * Hibernation WebSocket API.
 *
 * The `messagesByChannel(channelId)` shape seeds the current membership on
 * `shape_subscribe` and each write pokes the membership diff. The
 * `messages:sendMutator` custom mutator orders a watermarked push (`clientId` +
 * numeric `clientSeq`) against `__client_watermark`, writes authoritatively, and
 * echoes the applied `lastMutationId` on the response.
 */
class ConcreteSyncShard extends ShardDO {
    /** Every `sockets:wake` dispatch — the wake-up test reads a route frame's arrival here. */
    public readonly wakeCalls: string[] = [];

    /** Whether `/chat-wake` requires a verified user; the route-gate test flips it to simulate a redeploy. */
    public wakeRouteAuth = false;

    /** Resolves with the function path of the first stream that ended because its consumer went away. */
    public readonly streamAborted = Promise.withResolvers<string>();

    /** Chunks `flood:tail` has produced. */
    public flooded = 0;

    private migrated = false;

    /**
     * `race:list` — a live query whose FIRST run reads `messages`, then parks on
     * timer I/O until `race:release`. Timer I/O opens the input gate exactly as
     * a `.global()` D1 read, `ctx.vectors` or R2 does, so a write can commit and
     * flush while the seed is parked. `race:failRefreshes` makes every later run
     * throw (until `race:healRefreshes`), leaving the parked seed as the only
     * value that can reach the socket.
     */
    private readonly race = { calls: 0, failRefreshes: false, released: false, settled: false };

    private writer: DatabaseWriterLike | undefined;

    public override async handleRpc(functionPath: string, args: Record<string, unknown>): Promise<unknown> {
        if (functionPath === "sockets:wake") {
            this.wakeCalls.push(JSON.stringify(args));

            return null;
        }

        if (functionPath.startsWith("race:")) {
            return this.raceControl(functionPath);
        }

        if (functionPath === "rooms:notes") {
            return this.roomNotes(args);
        }

        const writer = this.getWriter();

        switch (functionPath) {
            case "messages:remove": {
                await writer.delete("messages", args["_id"] as string);

                break;
            }
            case "messages:send":
            case "messages:sendMutator": {
                await writer.insert(
                    "messages",
                    { _id: args["_id"], authorId: args["authorId"] ?? "u1", channelId: args["channelId"], text: args["text"] ?? "x" },
                    { allowExplicitId: true },
                );

                break;
            }
            default: {
                break;
            }
        }

        this.recordChangedTable("messages");

        return { id: args["_id"], ok: true };
    }

    /** `/chat-wake` is a `defineWebSocket` route; the wake-up test drives its frames. */
    protected override socketRoute(path: string): { auth: boolean; functionPath: string } | undefined {
        return path === "/chat-wake" ? { auth: this.wakeRouteAuth, functionPath: "sockets:wake" } : super.socketRoute(path);
    }

    // eslint-disable-next-line class-methods-use-this -- override classifies by `functionPath` alone, no instance state.
    protected override isCustomMutator(functionPath: string): boolean {
        return functionPath === "messages:sendMutator";
    }

    // eslint-disable-next-line class-methods-use-this -- the room is registered by topic alone, no instance state.
    protected override roomHandlerPath(topic: string): string | undefined {
        return topic === "room:notes" ? "rooms:notes" : undefined;
    }

    protected override resolveShape(
        name: string,
        args: Record<string, unknown>,
        identity?: { userId?: string },
    ): { effectiveWhere?: Record<string, unknown>; global?: boolean; table: string } | undefined {
        this.ensureMigrated();

        // A `.global()` table: its rows are in D1, not in this DO.
        if (name === "myProfiles") {
            return { effectiveWhere: { userId: identity?.userId ?? "anon" }, global: true, table: "profiles" };
        }

        // Identity-INDEPENDENT (relay-uniform): the where depends only on args, so
        // every caller resolves the same query — eligible for relay multicast.
        if (name === "messagesByChannel") {
            return { effectiveWhere: { channelId: args["channelId"] }, table: "messages" };
        }

        // Identity-DEPENDENT (non-uniform): scoped to the caller, so it must stay
        // owner-served and never be registered for relay multicast (plan 075 C2).
        if (name === "myInbox") {
            return { effectiveWhere: { authorId: identity?.userId ?? "anon" }, table: "messages" };
        }

        return undefined;
    }

    protected override async readGlobalShapeRows(resolved: {
        effectiveWhere?: Record<string, unknown>;
    }): Promise<{ doc: Record<string, unknown>; id: string }[]> {
        const { results } = await (this.env as Env).GLOBAL_DB.prepare("SELECT id, user_id FROM profiles WHERE user_id = ? ORDER BY id")
            .bind(resolved.effectiveWhere?.["userId"])
            .all<{ id: string; user_id: string }>();

        return results.map((row) => {
            return { doc: { _id: row.id, userId: row.user_id }, id: row.id };
        });
    }

    /**
     * `rows:tail` and `durable:tail` yield one channel's messages, then stay quiet until they are cancelled. `flood:tail` never stops
     * on its own.
     */
    protected override executeStream(
        functionPath: string,
        args: Record<string, unknown>,
    ): { durable?: { ttlMs?: number }; iterator: (signal: AbortSignal) => AsyncIterable<unknown> } | null {
        if (functionPath === "flood:tail") {
            return {
                iterator: async function* flood(this: ConcreteSyncShard, signal: AbortSignal): AsyncGenerator<string> {
                    while (!signal.aborted) {
                        this.flooded += 1;
                        yield "x".repeat(8192);
                    }
                }.bind(this),
            };
        }

        return functionPath === "rows:tail" || functionPath === "durable:tail"
            ? {
                  ...(functionPath === "durable:tail" ? { durable: {} } : {}),
                  iterator: async function* tail(this: ConcreteSyncShard, signal: AbortSignal): AsyncGenerator<string> {
                      yield* this.channelList(args["channelId"]).result;

                      await new Promise<void>((resolve) => {
                          signal.addEventListener("abort", () => {
                              resolve();
                          });
                      });
                      this.streamAborted.resolve(functionPath);
                  }.bind(this),
              }
            : null;
    }

    protected override async executeSubscription(
        functionPath: string,
        args: Record<string, unknown>,
    ): Promise<{ result: unknown; tables: Set<string> } | null> {
        if (functionPath === "channel:list") {
            return this.channelList(args["channelId"]);
        }

        if (functionPath !== "race:list") {
            return null;
        }

        this.ensureMigrated();
        this.race.calls += 1;

        const first = this.race.calls === 1;

        if (!first && this.race.failRefreshes) {
            throw new Error("race:list refresh failed");
        }

        const [row] = (this.sql as { exec: (query: string) => { toArray: () => { n: number }[] } }).exec(`SELECT COUNT(*) AS n FROM "messages"`).toArray();

        if (first) {
            while (!this.race.released) {
                // eslint-disable-next-line no-await-in-loop -- polling timer I/O is the point: it opens the input gate
                await new Promise<void>((resolve) => {
                    setTimeout(resolve, 10);
                });
            }

            this.race.settled = true;
        }

        return { result: { count: row?.n ?? 0 }, tables: new Set(["messages"]) };
    }

    protected override ensureMigrated(): void {
        if (this.migrated) {
            return;
        }

        runShardMigrations(this.sql as Parameters<typeof runShardMigrations>[0], messagesSchema, { cdc: true });
        this.migrated = true;
    }

    /**
     * `channel:list` — one channel's message texts. It reports no ranges, so any `messages` write
     * re-runs it; after a wake that is what every restored subscription does anyway.
     */
    private channelList(channelId: unknown): { result: string[]; tables: Set<string> } {
        this.ensureMigrated();

        const rows = (this.sql as { exec: (query: string) => { toArray: () => { __doc__: string }[] } })
            .exec(`SELECT "__doc__" FROM "messages" ORDER BY "id"`)
            .toArray();
        const texts = rows
            .map((row) => JSON.parse(row.__doc__) as { channelId: string; text: string })
            .filter((document) => document.channelId === channelId)
            .map((document) => document.text);

        return { result: texts, tables: new Set(["messages"]) };
    }

    private getWriter(): DatabaseWriterLike {
        this.ensureMigrated();
        this.writer ??= createShardCtxDb({
            broadcast: () => undefined,
            cdc: true,
            clock: () => 1_700_000_000_000,
            schema: messagesSchema,
            sql: this.sql as Parameters<typeof createShardCtxDb>[0]["sql"],
        });

        return this.writer;
    }

    /**
     * The `notes` room. A `message` writes a row and echoes it to the room only once the
     * write has committed (`socket.broadcast` queues until then); a `join` replays every
     * stored note to the joining socket, straight from SQLite.
     */
    private async roomNotes(args: Record<string, unknown>): Promise<unknown> {
        const writer = this.getWriter();
        const socket = args["socket"] as { broadcast: (payload: unknown) => void };

        if (args["kind"] === "message") {
            const message = args["message"] as { _id: string; text: string };

            await writer.insert("messages", { _id: message._id, authorId: "room", channelId: "notes", text: message.text }, { allowExplicitId: true });
            this.recordChangedTable("messages");
            socket.broadcast({ echo: message.text });
        }

        if (args["kind"] === "join") {
            // Rows are stored as a JSON document in `__doc__`, keyed by `id`.
            const rows = (this.sql as { exec: (query: string) => { toArray: () => { __doc__: string }[] } })
                .exec(`SELECT "__doc__" FROM "messages" ORDER BY "id"`)
                .toArray();
            const notes = rows.map((row) => JSON.parse(row.__doc__) as { channelId: string; text: string }).filter((doc) => doc.channelId === "notes");

            socket.broadcast({ history: notes.map((doc) => doc.text) });
        }

        return { ok: true };
    }

    private raceControl(functionPath: string): { calls: number; settled: boolean } {
        if (functionPath === "race:release") {
            this.race.released = true;
        }

        if (functionPath === "race:failRefreshes" || functionPath === "race:healRefreshes") {
            this.race.failRefreshes = functionPath === "race:failRefreshes";
        }

        return { calls: this.race.calls, settled: this.race.settled };
    }
}

class TestSyncDO extends DurableObject<Env> {
    private readonly shard: ConcreteSyncShard;

    public constructor(context: DurableObjectState, env: Env) {
        super(context, env);
        this.shard = new ConcreteSyncShard(context as unknown as ShardDOState, env);
    }

    public override fetch(request: Request): Promise<Response> {
        return this.shard.fetch(request);
    }

    public override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
        return this.shard.webSocketMessage(ws, message);
    }

    public override webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): Promise<void> {
        return this.shard.webSocketClose(ws, code, reason, wasClean);
    }

    public override alarm(): Promise<void> {
        return this.shard.alarm();
    }

    /** Route-handler dispatches seen by this instance (see `sockets:wake`). */
    public async wakeCalls(): Promise<string[]> {
        return this.shard.wakeCalls;
    }

    /** The first stream this instance saw cancelled, once it has. */
    public streamAborted(): Promise<string> {
        return this.shard.streamAborted.promise;
    }

    /** How many chunks `flood:tail` has produced, and whether a streamed response is open. */
    public streamState(): { flooded: number; open: boolean } {
        return { flooded: this.shard.flooded, open: this.shard.hasUnfinishedWork() };
    }

    /** Set `/chat-wake`'s auth requirement, as a redeploy that flips the route would. */
    public setWakeRouteAuth(auth: boolean): void {
        this.shard.wakeRouteAuth = auth;
    }

    /** Whether a socket that upgraded on `socketPath` still receives `topic` (see `socketMayReceiveRouteTopic`). */
    public routeTopicGate(socketPath: string, userId: string | undefined, topic: string): boolean {
        return this.shard["socketMayReceiveRouteTopic"]({ socketPath, userId }, topic);
    }

    /**
     * Accept-time tags of every live socket, for the durable-socket-id test.
     *
     * Exposed here because the property under test — that `ShardDO`'s upgrade
     * path accepts through `SocketHost` rather than calling
     * `state.acceptWebSocket` directly — is only observable from inside the DO.
     */
    public socketTags(): string[][] {
        return this.ctx.getWebSockets().map((ws) => this.ctx.getTags(ws));
    }

    /**
     * The owner's relayed-shape retention floor (`OwnerRelay.minShapeCursor()`).
     *
     * Reached through the `private relay` field because that is the only way to
     * observe it: `ShardDO.retentionFloor` folds it into the CDC sweep, which is
     * gated behind two retention env knobs and a 60s interval — so a test that
     * drove the sweep would prove the sweep works, not that the floor exists.
     * `private` is compile-time only, and this file already reaches past it for
     * `broadcastDelta`.
     */
    public relayShapeFloor(): number | undefined {
        return (this.shard as unknown as { relay?: { minShapeCursor: () => number | undefined } }).relay?.minShapeCursor();
    }
}

class TestSessionDO extends DurableObject<Env> {
    private readonly session: SessionDO;

    public constructor(context: DurableObjectState, env: Env) {
        super(context, env);
        this.session = new SessionDO(context, env);
    }

    public override fetch(request: Request): Promise<Response> {
        return this.session.fetch(request);
    }
}

/** The shard role of {@link TestMergedDO}: answers with its own instance name. */
class MergedShardRole {
    readonly #state: DurableObjectState;

    public constructor(state: DurableObjectState) {
        this.#state = state;
    }

    public fetch(): Response {
        return new Response(`shard:${String(this.#state.id.name)}`);
    }
}

/**
 * The scheduler role of {@link TestMergedDO}: `/arm` sets an alarm, the alarm
 * records which instance name it woke under, `/fired` reads that back. The wake
 * is the case under test — the merged class re-reads `ctx.id.name` on a cold
 * start with no request to go by.
 */
class MergedSchedulerRole {
    readonly #state: DurableObjectState;

    public constructor(state: DurableObjectState) {
        this.#state = state;
    }

    public async alarm(): Promise<void> {
        await this.#state.storage.put("fired", `scheduler:${String(this.#state.id.name)}`);
    }

    public async fetch(request: Request): Promise<Response> {
        if (new URL(request.url).pathname === "/arm") {
            await this.#state.storage.setAlarm(Date.now() + 20);

            return new Response("armed");
        }

        return new Response((await this.#state.storage.get<string>("fired")) ?? "pending");
    }
}

/**
 * The registry refuses any request not signed with the relay secret; this env supplies one without changing the pool's shared bindings.
 * The merge test signs with the same literal.
 */
const TEST_RELAY_SECRET = "workerd-test-relay-secret";

class TestShardRegistryRole extends ShardRegistryDO {
    public constructor(state: ConstructorParameters<typeof ShardRegistryDO>[0], env: unknown) {
        super(state, { ...(env as Record<string, unknown>), LUNORA_RELAY_SECRET: TEST_RELAY_SECRET });
    }
}

/** The revocation store answers only the root admin token; this env supplies one without changing the pool's shared bindings. */
const TEST_ADMIN_TOKEN = "workerd-test-admin-token";

class TestAdminRevocationDO extends AdminRevocationDO {
    public constructor(state: ConstructorParameters<typeof AdminRevocationDO>[0], env: unknown) {
        super(state, { ...(env as Record<string, unknown>), LUNORA_ADMIN_TOKEN: TEST_ADMIN_TOKEN });
    }
}

const TestMergedDO = mergeDurableObjects({ scheduler: MergedSchedulerRole, shard: MergedShardRole, shardRegistry: TestShardRegistryRole });

const handler = {
    async fetch(_request: Request, _env: Env): Promise<Response> {
        return new Response("test-worker", { status: 200 });
    },
};

export default handler;
export { DeliveryAuthorizationTestDO } from "./delivery-authorization-worker";
export { TestAdminRevocationDO, TestCounterDO, TestEchoDO, TestLiveShardDO, TestMergedDO, TestSessionDO, TestShardDO, TestSyncDO };
export { default as TestLazyShardDO } from "./lazy-gate/worker";
export type { Env };
